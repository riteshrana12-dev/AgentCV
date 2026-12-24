"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Headphones, LoaderCircle, Mic, MicOff, RefreshCw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type DeviceReadinessPanelProps = {
  onStreamChange: (stream: MediaStream | null) => void;
  onAmplitudeReader: (reader: () => number) => void;
  onSpeakerTestChange: (tested: boolean) => void;
  disabled?: boolean;
};

export function DeviceReadinessPanel({ onStreamChange, onAmplitudeReader, onSpeakerTestChange, disabled = false }: DeviceReadinessPanelProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [permissionState, setPermissionState] = useState<"idle" | "requesting" | "ready" | "denied" | "missing" | "error">("idle");
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [outputTested, setOutputTested] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sampleRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const frameRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRef = useRef(0);

  const stopCurrentStream = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    setLevel(0);
    levelRef.current = 0;
    onStreamChange(null);
    if (audioContextRef.current) void audioContextRef.current.close();
    audioContextRef.current = null;
    analyserRef.current = null;
    sampleRef.current = null;
    onAmplitudeReader(() => 0);
  }, [onAmplitudeReader, onStreamChange]);

  useEffect(() => {
    onAmplitudeReader(() => levelRef.current);
    return stopCurrentStream;
  }, [onAmplitudeReader, stopCurrentStream]);

  useEffect(() => {
    if (!stream) return;
    const analyser = analyserRef.current;
    const samples = sampleRef.current;
    if (!analyser || !samples) return;
    let lastUiUpdate = 0;
    const draw = (time: number) => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const centered = (sample - 128) / 128;
        sum += centered * centered;
      }
      const rms = Math.min(1, Math.sqrt(sum / samples.length) * 3.6);
      levelRef.current = rms;
      if (time - lastUiUpdate > 90) {
        setLevel(rms);
        lastUiUpdate = time;
      }
      frameRef.current = requestAnimationFrame(draw);
    };
    frameRef.current = requestAnimationFrame(draw);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [stream]);

  const startMicrophoneTest = async (requestedDeviceId = deviceId) => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState("missing");
      setError("This browser does not support microphone access. Try a current version of Chrome, Edge, Firefox, or Safari.");
      return;
    }
    if (streamRef.current) stopCurrentStream();
    setPermissionState("requesting");
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(requestedDeviceId ? { deviceId: { exact: requestedDeviceId } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const context = new AudioContext();
      await context.resume();
      const source = context.createMediaStreamSource(nextStream);
      const analyser = context.createAnalyser();
      const silentMonitor = context.createGain();
      analyser.fftSize = 256;
      silentMonitor.gain.value = 0;
      source.connect(analyser);
      analyser.connect(silentMonitor);
      silentMonitor.connect(context.destination);
      streamRef.current = nextStream;
      audioContextRef.current = context;
      analyserRef.current = analyser;
      sampleRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      setStream(nextStream);
      onStreamChange(nextStream);
      setPermissionState("ready");
      const available = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = available.filter((item) => item.kind === "audioinput");
      setDevices(audioInputs);
      const activeDevice = nextStream.getAudioTracks()[0]?.getSettings().deviceId;
      if (activeDevice) setDeviceId(activeDevice);
      if (!audioInputs.length) {
        setPermissionState("missing");
        setError("No microphone device was found. Connect a microphone and test again.");
      }
    } catch (cause) {
      const domError = cause as DOMException;
      const denied = domError.name === "NotAllowedError" || domError.name === "PermissionDeniedError";
      setPermissionState(denied ? "denied" : "error");
      setError(denied
        ? "Microphone access was blocked. Allow microphone access for this site in your browser settings, then try again."
        : domError.name === "NotFoundError"
          ? "No microphone was detected. Connect or enable a microphone and try again."
          : "The microphone test could not start. Check that another app is not exclusively using the device, then retry.");
    }
  };

  const playOutputTest = async () => {
    try {
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 520;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.09, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.42);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.45);
      oscillator.onended = () => void context.close();
      setOutputTested(true);
      onSpeakerTestChange(true);
    } catch {
      setError("Audio playback is blocked. Click the test button again and allow audio in your browser.");
    }
  };

  const browserSupported = typeof window !== "undefined" && "mediaDevices" in navigator && "RTCPeerConnection" in window && "AudioContext" in window;
  const percent = Math.min(100, Math.round(level * 150));

  return (
    <section className="device-readiness" aria-labelledby="device-readiness-title">
      <div className="device-readiness-header"><span><Headphones /></span><div><p className="interview-overline">BEFORE YOU CONNECT</p><h2 id="device-readiness-title">Check your setup</h2><p>Test your microphone and speaker. We’ll reuse this microphone when you start.</p></div></div>
      <div className="device-readiness-checks">
        <div className="device-check-row"><span className={`device-check-icon ${permissionState === "ready" ? "is-ready" : ""}`}>{permissionState === "ready" ? <Check /> : permissionState === "requesting" ? <LoaderCircle className="animate-spin" /> : <Mic />}</span><div className="device-check-copy"><b>Microphone</b><small>{permissionState === "ready" ? "Ready · live input level shown below" : permissionState === "requesting" ? "Waiting for browser permission..." : permissionState === "denied" ? "Permission is blocked" : permissionState === "missing" ? "No microphone found" : "Not tested yet"}</small></div><Button type="button" variant="outline" size="sm" disabled={disabled || permissionState === "requesting"} onClick={() => void startMicrophoneTest()}>{permissionState === "requesting" ? <LoaderCircle className="animate-spin" /> : permissionState === "ready" ? <><RefreshCw /> Retest</> : "Test mic"}</Button></div>
        {permissionState === "ready" && <>
          {devices.length > 1 && <div className="device-select-row"><label htmlFor="interview-mic-device">Microphone</label><Select value={deviceId} onValueChange={(value) => { if (value) { setDeviceId(value); void startMicrophoneTest(value); } }}><SelectTrigger id="interview-mic-device" className="device-select"><SelectValue placeholder="Choose microphone" /></SelectTrigger><SelectContent>{devices.map((device, index) => <SelectItem key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</SelectItem>)}</SelectContent></Select></div>}
          <div className="device-level" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div><span>INPUT LEVEL</span><strong>{percent > 4 ? "Sound detected" : "Say a few words"}</strong></div><div className="device-level-bars" aria-hidden="true">{Array.from({ length: 22 }, (_, index) => <i key={index} data-lit={index < Math.round(percent / 4.6)} style={{ height: `${23 + ((index * 37) % 57)}%` }} />)}</div></div>
        </>}
        <div className="device-check-row device-check-output"><span className={`device-check-icon ${outputTested ? "is-ready" : ""}`}>{outputTested ? <Check /> : <Volume2 />}</span><div className="device-check-copy"><b>Speaker</b><small>{outputTested ? "Test sound played · make sure you can hear it" : "Play a short test tone"}</small></div><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void playOutputTest()}>Play sound</Button></div>
      </div>
      <div className="device-readiness-footer"><span className={`device-support-state ${browserSupported ? "is-ready" : ""}`}><i />{browserSupported ? "Browser supports microphone and WebRTC" : "This browser may not support the live interview"}</span><span>Microphone access is requested only when you test it.</span></div>
      {error && <p className="device-readiness-error" role="alert"><MicOff />{error}</p>}
    </section>
  );
}
