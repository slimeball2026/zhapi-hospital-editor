import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

function fromHex(hex: string) {
  const rgb = parseInt(hex.slice(1), 16);
  const red = rgb >> 16,
    green = (rgb >> 8) & 255,
    blue = rgb & 255;
  const high = Math.max(red, green, blue);
  const delta = high - Math.min(red, green, blue);
  const sector = !delta
    ? 0
    : high === red
      ? (green - blue) / delta
      : high === green
        ? 2 + (blue - red) / delta
        : 4 + (red - green) / delta;
  return {
    hue: ((sector + 6) % 6) * 60,
    saturation: high ? delta / high : 0,
    brightness: high / 255,
  };
}

function toHex({ hue, saturation, brightness }: ReturnType<typeof fromHex>) {
  function channel(offset: number) {
    const sector = (offset + hue / 60) % 6;
    const weight = Math.max(0, Math.min(1, sector, 4 - sector));
    return Math.round(255 * brightness * (1 - saturation * weight))
      .toString(16)
      .padStart(2, "0");
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

type Props = {
  label: string;
  value: string;
  onPreview: (color: string | null) => void;
  onCommit: (color: string) => void;
};

export function ColorField({ label, value, onPreview, onCommit }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [tone, setTone] = useState(() => fromHex(value));
  const hex = toHex(tone);

  useLayoutEffect(() => {
    setTone((current) =>
      toHex(current) === value.toLowerCase() ? current : fromHex(value),
    );
  }, [value]);

  const finish = useEffectEvent(() => onCommit(input.current!.value));
  useEffect(() => {
    const control = input.current!;
    control.addEventListener("change", finish);
    return () => control.removeEventListener("change", finish);
  }, []);

  function open(event: React.MouseEvent<HTMLInputElement>) {
    const panel = picker.current!;
    if (!panel.showPopover) return;
    event.preventDefault();
    const anchor = event.currentTarget.getBoundingClientRect();
    panel.showPopover();
    const left = Math.min(anchor.left, innerWidth - panel.offsetWidth - 8);
    const top =
      anchor.bottom + panel.offsetHeight + 8 < innerHeight
        ? anchor.bottom + 5
        : anchor.top - panel.offsetHeight - 5;
    panel.style.left = `${Math.max(8, left)}px`;
    panel.style.top = `${Math.max(8, top)}px`;
    panel.focus();
  }

  function cancel() {
    if (pointer.current === null) return;
    pointer.current = null;
    setTone(fromHex(value));
    onPreview(null);
  }

  function drag(hueOnly: boolean) {
    function update(event: React.PointerEvent, finish = false) {
      if (pointer.current !== event.pointerId) return;
      const box = event.currentTarget.getBoundingClientRect();
      const clamp = (ratio: number) => Math.min(1, Math.max(0, ratio));
      const horizontal = clamp((event.clientX - box.left) / box.width);
      const next = hueOnly
        ? { ...tone, hue: horizontal * 360 }
        : {
            ...tone,
            saturation: horizontal,
            brightness: clamp((box.bottom - event.clientY) / box.height),
          };
      setTone(next);
      if (finish) {
        pointer.current = null;
        onCommit(toHex(next));
      } else onPreview(toHex(next));
    }
    return {
      onPointerDown(event: React.PointerEvent) {
        if (event.button !== 0 || pointer.current !== null) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = event.pointerId;
        update(event);
      },
      onPointerMove: (event: React.PointerEvent) => update(event),
      onPointerUp: (event: React.PointerEvent) => update(event, true),
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
    };
  }

  return (
    <>
      <label>
        {label}
        <input
          ref={input}
          type="color"
          value={hex}
          onClick={open}
          onInput={(event) => {
            setTone(fromHex(event.currentTarget.value));
            onPreview(event.currentTarget.value);
          }}
        />
      </label>
      <div
        ref={picker}
        popover="auto"
        className="color-picker"
        role="dialog"
        aria-label={`${label}调色板`}
        tabIndex={-1}
        onBeforeToggle={(event) => {
          if (event.newState === "closed") cancel();
        }}
      >
        <div
          className="color-plane"
          style={{ backgroundColor: `hsl(${tone.hue} 100% 50%)` }}
          {...drag(false)}
        >
          <i
            style={{
              left: `${tone.saturation * 100}%`,
              top: `${(1 - tone.brightness) * 100}%`,
              background: hex,
            }}
          />
        </div>
        <div className="color-hue" {...drag(true)}>
          <i style={{ left: `${tone.hue / 3.6}%`, top: "50%" }} />
        </div>
        <div className="row">
          <output>{hex.toUpperCase()}</output>
          <button
            onClick={() => {
              picker.current!.hidePopover();
              input.current!.showPicker();
            }}
          >
            系统取色
          </button>
        </div>
      </div>
    </>
  );
}
