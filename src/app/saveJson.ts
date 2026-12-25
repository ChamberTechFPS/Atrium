/** Saves a file through the browser's download, which puts it in the Downloads folder. */
export function saveJson(name: string, content: unknown) {
  const text = JSON.stringify(content, null, 2);
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
