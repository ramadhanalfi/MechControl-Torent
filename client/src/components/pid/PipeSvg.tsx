import { C } from './pidUtils';

interface Props {
  d: string;
  /** Flow in the pipe. Animated dashes appear when > 0.5. Draw the path in the flow direction. */
  flow?: number;
  /** Flow that corresponds to the fastest animation. */
  refFlow?: number;
  speed?: number;
  color?: string;
}

export function PipeSvg({ d, flow = 0, refFlow = 80, speed = 1, color = C.flow }: Props) {
  const duration = Math.min(1.8, Math.max(0.4, 1.8 - 1.4 * (flow / refFlow))) / speed;
  return (
    <g>
      <path d={d} fill="none" stroke={C.pipe} strokeWidth={9} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={C.pipeBore} strokeWidth={5} strokeLinejoin="round" />
      {flow > 0.5 && (
        <path d={d} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" className="pipe-flow" style={{ animationDuration: `${duration}s` }} />
      )}
    </g>
  );
}
