export type InterviewEvent =
  | {
      type: "barge_in";
    }
  | {
      type: "agent_audio_final";
    }
  | {
      type: "audio_processing";
      echoCancellation?: boolean | null;
      noiseSuppression?: boolean | null;
      autoGainControl?: boolean | null;
      server_denoising?: boolean;
    }
  | {
      type: "agent_audio_activity";
      playing: boolean;
    }
  | {
      type: "state_change";
      state: "preparing" | "listening" | "thinking" | "speaking" | "ended";
    }
  | {
      type: "transcript";
      text: string;
      is_final: boolean;
    }
  | {
      type: "agent_text";
      text: string;
    }
  | {
      type: "agent_audio_fallback";
      text: string;
    }
  | {
      type: "error";
      detail: string;
    }
  | {
      type: "transport_error";
      detail: string;
    }
  | {
      type: "ended";
      reason?: string;
    }
  | {
      type: "timer";
      remaining_seconds: number;
      duration_seconds: number;
    };

export type EventHandler = (event: InterviewEvent) => void;
