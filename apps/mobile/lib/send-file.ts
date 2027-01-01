import type { UploadIntent } from '@fgos/contracts';
import { File } from 'expo-file-system';

/** The name and size of a picked photo as it will be sent. iOS may have converted the original. */
export function describeFile(uri: string): { name: string; size: number } {
  const { name, size } = new File(uri);
  return { name, size: size ?? 0 };
}

/** Sends a file straight from the disk, so a large photo never has to fit in memory. */
export async function sendFile(
  uri: string,
  { uploadUrl, headers }: UploadIntent,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const { status } = await new File(uri).upload(uploadUrl, {
      httpMethod: 'PUT',
      headers,
      signal,
      onProgress: ({ bytesSent, totalBytes }) =>
        onProgress(totalBytes > 0 ? bytesSent / totalBytes : 0),
    });
    return status === 200;
  } catch {
    return false;
  }
}
