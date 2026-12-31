/** Lets the browser download something that was made here. */
export function saveFile(blob: Blob, name: string, ending: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  // Some characters are not allowed in the names of files.
  link.download = `${name.replace(/[\\/:*?"<>|.]+/g, '-')}.${ending}`;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
