// Where Video Studio keeps its files: storage/videos/<society>/<video>/v<version>/. Server-only.
import path from 'path';

export const VIDEO_DIR = process.env.VIDEO_DIR || path.join(process.cwd(), 'storage', 'videos');
