import { useRef, useState } from "react";
import { cn } from "../lib/cn.ts";
import type { Readout } from "../lib/readout.tsx";
import { subsystemColors } from "./subsystems.ts";

/**
 * useReadoutPlace returns what a card's place for readouts shows: `readout`, the
 * readout that is given now, if any; `shown`, the one to draw, which is the last
 * one given, kept for the moment that it takes to go; and `setReadout`, which a
 * card gives its charts and bars through `ReadoutContext`.
 */
export function useReadoutPlace() {
	const [readout, setReadout] = useState<Readout>();
	const last = useRef(readout);
	if (readout) {
		last.current = readout;
	}

	return { readout, shown: readout ?? last.current, setReadout };
}

/**
 * ReadoutLines draws a readout, right-aligned, as at most two lines: the subject
 * or nothing, then the figure, with its label before it and its unit and share
 * after it, then the age or nothing. It is never more than two lines, so that it
 * never makes the card's top row taller and doesn't move anything under the
 * pointer.
 *
 * The figure and the share are the measurement, so they are in the color of the
 * chart or the bar that is pointed at: the color of the readout's subsystem, if
 * it has one, or else of the card's. The rest is in `foreground-subtlest`: the
 * thing that the measurement is of, its unit, its label and how long ago it was.
 *
 * It is what a pointer shows, and the same figures are given as text elsewhere,
 * so it is hidden from assistive technology by whatever holds it.
 */
export function ReadoutLines({ readout }: { readout: Readout }) {
	return (
		<>
			{readout.subject !== undefined && (
				<span className="text-foreground-subtlest">{readout.subject}</span>
			)}
			<span
				className={cn(
					"font-semibold text-(--subsystem)",
					readout.subsystem && subsystemColors[readout.subsystem],
				)}
			>
				{readout.label !== undefined && (
					<span className="font-normal text-foreground-subtlest">
						{readout.label}{" "}
					</span>
				)}
				{readout.figure}
				{readout.unit !== undefined && (
					<span className="font-normal text-foreground-subtlest">
						{" "}
						{readout.unit}
					</span>
				)}
				{readout.share !== undefined && (
					<>
						<span className="font-normal text-foreground-subtlest">, </span>
						{readout.share}
					</>
				)}
			</span>
			{readout.age !== undefined && (
				<span className="text-foreground-subtlest">{readout.age}</span>
			)}
		</>
	);
}
