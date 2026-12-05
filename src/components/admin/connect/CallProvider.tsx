"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MeetingModal } from "./MeetingModal";

interface OpenMeeting {
  id: string;
  jitsiRoomId: string;
  audioOnly: boolean;
  isCreator: boolean;
}

interface JoinableMeeting {
  id: string;
  jitsiRoomId: string;
  createdById: string;
}

interface CallContextValue {
  openMeeting: OpenMeeting | null;
  startMeeting: (roomId: string, type: "AUDIO" | "VIDEO") => Promise<{ error?: string }>;
  joinMeeting: (meeting: JoinableMeeting, audioOnly: boolean) => void;
  leaveMeeting: () => Promise<void>;
  endMeetingForAll: () => Promise<void>;
}

const CallContext = createContext<CallContextValue | null>(null);

// A page refresh always drops the live Jitsi connection (the browser tears
// down the iframe). The open call is remembered per tab so the reloaded page
// rejoins it automatically, and a beforeunload prompt warns first.
const STORAGE_KEY = "vk-connect-open-call";

// Owns the single active-call state for the whole admin app so the Jitsi
// session survives client-side navigation between admin pages — a call
// started or joined from Connect must not be tied to that page's component
// tree, or navigating away disposes the iframe and drops the call.
export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCall must be used within CallProvider");
  return ctx;
}

interface Props {
  currentUserId: string;
  currentUserName: string;
  children: ReactNode;
}

export function CallProvider({ currentUserId, currentUserName, children }: Props) {
  const [openMeeting, setOpenMeeting] = useState<OpenMeeting | null>(null);
  const noAnswerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearNoAnswerTimer = useCallback(() => {
    if (noAnswerTimerRef.current) {
      clearTimeout(noAnswerTimerRef.current);
      noAnswerTimerRef.current = null;
    }
  }, []);

  const startMeeting = useCallback(
    async (roomId: string, type: "AUDIO" | "VIDEO"): Promise<{ error?: string }> => {
      try {
        const res = await fetch(`/api/connect/rooms/${roomId}/meetings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type }),
        });
        const data = await res.json();

        if (res.status === 409 && data.meetingId) {
          // Active meeting already exists — join it instead
          const joinRes = await fetch(`/api/connect/meetings/${data.meetingId}/join`, {
            method: "POST",
          });
          if (joinRes.ok) {
            const joinData = await joinRes.json();
            setOpenMeeting({
              id: data.meetingId,
              jitsiRoomId: joinData.jitsiRoomId,
              audioOnly: type === "AUDIO",
              isCreator: false,
            });
          }
          return {};
        }

        if (!res.ok) return { error: data.error ?? "Failed to start meeting" };

        const newMeetingId = data.id;
        setOpenMeeting({
          id: newMeetingId,
          jitsiRoomId: data.jitsiRoomId,
          audioOnly: type === "AUDIO",
          isCreator: true,
        });
        // Auto-end after 30s if nobody joins
        clearNoAnswerTimer();
        noAnswerTimerRef.current = setTimeout(async () => {
          noAnswerTimerRef.current = null;
          await fetch(`/api/connect/meetings/${newMeetingId}/end`, { method: "POST" }).catch(
            () => {},
          );
          setOpenMeeting(null);
        }, 30_000);
        return {};
      } catch {
        return { error: "Failed to start meeting. Please try again." };
      }
    },
    [clearNoAnswerTimer],
  );

  const joinMeeting = useCallback(
    (meeting: JoinableMeeting, audioOnly: boolean) => {
      setOpenMeeting({
        id: meeting.id,
        jitsiRoomId: meeting.jitsiRoomId,
        audioOnly,
        isCreator: meeting.createdById === currentUserId,
      });
    },
    [currentUserId],
  );

  const leaveMeeting = useCallback(async () => {
    if (!openMeeting) return;
    clearNoAnswerTimer();
    const mid = openMeeting.id;
    setOpenMeeting(null);
    await fetch(`/api/connect/meetings/${mid}/leave`, { method: "POST" }).catch(() => {});
  }, [openMeeting, clearNoAnswerTimer]);

  const endMeetingForAll = useCallback(async () => {
    if (!openMeeting) return;
    clearNoAnswerTimer();
    const mid = openMeeting.id;
    setOpenMeeting(null);
    await fetch(`/api/connect/meetings/${mid}/end`, { method: "POST" }).catch(() => {});
  }, [openMeeting, clearNoAnswerTimer]);

  const handleAnswered = useCallback(() => {
    clearNoAnswerTimer();
  }, [clearNoAnswerTimer]);

  // After a refresh: rejoin the call this tab was in, if it's still running.
  useEffect(() => {
    let saved: OpenMeeting | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null");
    } catch {
      saved = null;
    }
    if (!saved?.id) return;
    const meeting = saved;
    fetch(`/api/connect/meetings/${meeting.id}/join`, { method: "POST" })
      .then(async (res) => {
        if (!res.ok) {
          sessionStorage.removeItem(STORAGE_KEY);
          return;
        }
        const data = (await res.json()) as { jitsiRoomId: string };
        setOpenMeeting((current) => current ?? { ...meeting, jitsiRoomId: data.jitsiRoomId });
      })
      .catch(() => {});
  }, []);

  // Remember the open call for this tab, and warn before a refresh/close
  // would drop it.
  useEffect(() => {
    if (!openMeeting) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(openMeeting));
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [openMeeting]);

  return (
    <CallContext.Provider
      value={{ openMeeting, startMeeting, joinMeeting, leaveMeeting, endMeetingForAll }}
    >
      {children}
      {openMeeting && (
        <MeetingModal
          meetingId={openMeeting.id}
          jitsiRoomId={openMeeting.jitsiRoomId}
          displayName={currentUserName}
          audioOnly={openMeeting.audioOnly}
          isCreator={openMeeting.isCreator}
          onLeave={leaveMeeting}
          onEndForAll={endMeetingForAll}
          onAnswered={handleAnswered}
        />
      )}
    </CallContext.Provider>
  );
}
