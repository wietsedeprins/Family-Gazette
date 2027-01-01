import type { UploadIntent } from '@fgos/contracts';

/** `fetch` cannot tell how far an upload is. */
export function sendFile(
  { uploadUrl, headers }: UploadIntent,
  file: File,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open('PUT', uploadUrl);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = ({ loaded, total }) => onProgress(loaded / total);
    request.onloadend = () => resolve(request.status === 200);
    signal.addEventListener('abort', () => request.abort());
    request.send(file);
  });
}
