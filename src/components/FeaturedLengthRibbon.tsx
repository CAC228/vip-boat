"use client";

import { forwardRef, useId, useImperativeHandle, useState, type ReactNode } from "react";

export type LengthRibbonHandle = { moveTo: (position: number) => void };
type Props = {
  lengths: string[];
  onSelect: (position: number) => void;
  children: ReactNode;
};

const face = "M 20 154 C 25 242 204 294 460 294 C 716 294 895 242 900 154 L 900 203 C 895 291 716 343 460 343 C 204 343 25 291 20 203 Z";
const back = "M 20 151 C 26 70 217 26 460 26 C 703 26 894 70 900 151 L 900 196 C 894 115 703 71 460 71 C 217 71 26 115 20 196 Z";
const frontEnd = 3.65;
const backEnd = 6.7;
const frontBaseline = makeBaseline([460, 204, 25, 20], [326, 326, 274, 186]);
const backBaseline = makeBaseline([20, 26, 217, 460], [181, 100, 56, 56]);
const wrap = (index: number, count: number) => (index % count + count) % count;
const ink = [29, 42, 44];
const accent = [21, 100, 110];

function coordinate([a, b, c, d]: number[], t: number) {
  const u = 1 - t;
  return {
    point: u ** 3 * a + 3 * u ** 2 * t * b + 3 * u * t ** 2 * c + t ** 3 * d,
    tangent: u ** 2 * (b - a) + 2 * u * t * (c - b) + t ** 2 * (d - c),
  };
}

function makeBaseline(x: number[], y: number[]) {
  const samples = 48;
  const distances = [0];
  let previousX = x[0];
  let previousY = y[0];
  for (let step = 1; step <= samples; step++) {
    const t = step / samples;
    const nextX = coordinate(x, t).point;
    const nextY = coordinate(y, t).point;
    distances.push(distances[step - 1] + Math.hypot(nextX - previousX, nextY - previousY));
    previousX = nextX;
    previousY = nextY;
  }
  return { x, y, distances, samples };
}

function curvePosition(baseline: ReturnType<typeof makeBaseline>, progress: number) {
  const { distances, samples } = baseline;
  const target = progress * distances[samples];
  const step = distances.findIndex(length => length >= target);
  if (step <= 0) return 0;
  const part = (target - distances[step - 1]) / (distances[step] - distances[step - 1]);
  return (step - 1 + part) / samples;
}

function markPose(offset: number, behind: boolean) {
  const distance = Math.abs(offset);
  const baseline = behind ? backBaseline : frontBaseline;
  const progress = behind ? (distance - frontEnd) / (backEnd - frontEnd) : distance / frontEnd;
  const t = curvePosition(baseline, progress);
  const x = coordinate(baseline.x, t);
  const y = coordinate(baseline.y, t);
  const right = offset > 0;
  // The text stays upright on both sides of the ribbon.
  const flip = behind === right ? -1 : 1;
  const angle = Math.atan2(y.tangent * flip, Math.abs(x.tangent)) * 180 / Math.PI;
  const approach = Math.max(0, 1 - distance / 1.55);
  const emphasis = approach ** 2 * (3 - 2 * approach);
  const scale = behind ? .9 : 1 + .5 * emphasis;
  const opacity = behind ? Math.min(.5, (distance - frontEnd) * 1.7)
    : Math.min(1, (frontEnd - distance) * 2.8);
  const position = right ? 920 - x.point : x.point;
  return {
    color: behind ? "#626d65" : `rgb(${ink.map((channel, i) => Math.round(channel + (accent[i] - channel) * emphasis)).join(" ")})`,
    opacity,
    transform: `translate(${position.toFixed(2)}px, ${y.point.toFixed(2)}px) rotate(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
  };
}

export const FeaturedLengthRibbon = forwardRef<LengthRibbonHandle, Props>(function FeaturedLengthRibbon(
  { lengths, onSelect, children }, ref,
) {
  const id = useId();
  const [position, setPosition] = useState(0);
  useImperativeHandle(ref, () => ({ moveTo: setPosition }), []);

  const count = lengths.length;
  const centre = Math.round(position);
  const marks = Math.min(count, 15);
  const first = centre - Math.floor((marks - 1) / 2);

  function side(behind: boolean) {
    const shape = behind ? back : face;
    const gradient = id + (behind ? "-rear" : "-front");
    const clip = gradient + "-edge";
    const light = gradient + "-light";
    return (
      <svg className={"featured__ribbon featured__ribbon--" + (behind ? "back" : "front")}
        viewBox="0 0 920 357" aria-hidden="true">
        <defs>
          <linearGradient id={gradient}>
            <stop stopColor={behind ? "#cbd1c7" : "#dddcd1"} />
            <stop offset=".26" stopColor={behind ? "#e3e5da" : "#f2f1e7"} />
            <stop offset=".5" stopColor={behind ? "#f7f6ec" : "#fffdf7"} />
            <stop offset=".74" stopColor={behind ? "#e3e5da" : "#f2f1e7"} />
            <stop offset="1" stopColor={behind ? "#cbd1c7" : "#dddcd1"} />
          </linearGradient>
          <linearGradient id={light} x2="0" y2="100%">
            <stop stopColor="#fffdf5" stopOpacity=".28" />
            <stop offset="1" stopColor={behind ? "#647971" : "#968b72"} stopOpacity=".13" />
          </linearGradient>
          <clipPath id={clip}><path d={shape} /></clipPath>
        </defs>
        <path d={shape} fill={`url(#${gradient})`} />
        <path d={shape} fill={`url(#${light})`} stroke="#fffdf5" strokeWidth="1.25" />
        <g clipPath={`url(#${clip})`}>
          {Array.from({ length: marks }, (_, slot) => {
            const step = first + slot;
            const offset = step - position;
            const distance = Math.abs(offset);
            if (behind ? distance <= frontEnd || distance >= backEnd : distance >= frontEnd) return null;
            const index = wrap(step, count);
            return (
              <g key={step} data-ribbon-index={index} style={markPose(offset, behind)}>
                <text textAnchor="middle"
                  className={behind ? "featured__back-value" : "featured__length"}
                  data-distance={Math.min(3, Math.round(distance))}
                  data-selected={!behind && step === centre ? "" : undefined}
                  onClick={behind ? undefined : () => onSelect(step)}>
                  {lengths[index]}<tspan className="featured__unit"> м</tspan>
                </text>
                <path className="featured__ribbon-tick stroke-[#52716c] opacity-45" d="M 0 5 v 5" />
              </g>
            );
          })}
        </g>
      </svg>
    );
  }

  return <>{side(true)}{children}{side(false)}</>;
});
