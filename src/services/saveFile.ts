import { Capacitor, registerPlugin } from '@capacitor/core';

const files = registerPlugin<{
  save(options: { filename: string; type: string; content: string }): Promise<void>;
}>('ReportFiles');

export async function saveFile(blob: Blob, filename: string) {
  if (Capacitor.getPlatform() === 'android') {
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return files.save({ filename, type: blob.type, content });
  }
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}
