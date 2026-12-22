"use client";
// A box for one line of text that grows when the text is longer than the box is
// wide, so that nothing is hidden on a phone. It never holds a line break.
import { type ComponentProps, useLayoutEffect, useRef } from "react";

type Props = Omit<ComponentProps<"textarea">, "value" | "onChange" | "rows"> & { value: string; set: (value: string) => void };
export function Growing({ value, set, className = "", ...rest }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another text needs another height
  useLayoutEffect(() => {
    const area = box.current;
    if (!area || CSS.supports("field-sizing", "content")) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={box}
      rows={1}
      dir="auto"
      className={`growing ${className}`}
      value={value}
      onChange={(event) => set(event.currentTarget.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
      }}
      {...rest}
    />
  );
}
