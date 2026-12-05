import { AppError } from "./errors";

export interface AudioKind {
  extension: string;
  type: string;
}

/** Identifies the container from its first bytes; the MIME type a client sends is not trusted. */
export function sniffAudio(bytes: Uint8Array): AudioKind {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { extension: "webm", type: "audio/webm" };
  }
  if (ascii(0, 4) === "OggS") return { extension: "ogg", type: "audio/ogg" };
  if (ascii(4, 8) === "ftyp") return { extension: "mp4", type: "audio/mp4" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return { extension: "wav", type: "audio/wav" };
  throw new AppError("AUDIO_UNSUPPORTED");
}
