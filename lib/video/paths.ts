// Where Video Studio keeps its files: storage/videos/<society>/<video>/v<version>/, and the
// presenter's recordings in storage/videos/<society>/<video>/takes/. Server-only.
import os from 'os';
import path from 'path';

export const VIDEO_DIR = process.env.VIDEO_DIR || path.join(process.cwd(), 'storage', 'videos');
// The video engine (~/video-lab): its ffmpeg and ffprobe are used to check recordings
export const ENGINE_DIR = process.env.VIDEO_ENGINE_DIR || path.join(os.homedir(), 'video-lab');
