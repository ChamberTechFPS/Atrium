import type { ReactNode } from "react";

/** A button that opens the file picker. */
export function FileButton({
  accept,
  multiple,
  disabled,
  onPick,
  children,
}: {
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  onPick: (files: File[]) => void;
  children: ReactNode;
}) {
  return (
    <label>
      {children}
      <input
        type="file"
        className="visuallyHidden"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onPick(files);
          // Picking the same file again should work too.
          e.target.value = "";
        }}
      />
    </label>
  );
}
