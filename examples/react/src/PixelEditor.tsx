// A thin React wrapper around the framework-free element. Options are set
// once on mount; callbacks go through a ref so they always see fresh props.
import { useEffect, useRef, type CSSProperties } from "react";
import { definePixelEditor, type PixelEditorElement, type PixelEditorOptions } from "@pixeldoll/editor";

definePixelEditor();

type Props = PixelEditorOptions & { style?: CSSProperties; onReady?: (el: PixelEditorElement) => void };

export function PixelEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const el = document.createElement("pixel-editor") as PixelEditorElement;
    const { style: _style, onReady: _onReady, ...opts } = latest.current;
    el.options = {
      ...opts,
      onSave: (r) => latest.current.onSave?.(r),
      onDirtyChange: (d) => latest.current.onDirtyChange?.(d),
    };
    el.style.height = "100%";
    host.current!.append(el);
    void el.ready.then(() => latest.current.onReady?.(el));
    return () => el.remove();
  }, []);

  return <div ref={host} style={{ height: 480, ...props.style }} />;
}
