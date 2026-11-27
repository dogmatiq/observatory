import { type ReactNode, useEffect, useMemo, useState } from "react";
import { installationOf, type SkySite } from "../fixtures/sky.ts";
import { nounFor } from "../lib/format.ts";

/**
 * The numbers of applications that the timelapse shows, one for each of its
 * steps: from one to about five hundred and fifty, each about an eighth more
 * than the one before, so that it spends as long on small installations as on
 * large ones.
 */
const steps = [
	...new Set(Array.from({ length: 49 }, (_, k) => Math.round(550 ** (k / 48)))),
];

/**
 * UniverseTimelapse plays a sky of the universe view, which `sky` draws, of an
 * installation as it grows,
 * from one application to the largest that the Observatory is designed for,
 * one step a second, with a control to pause it and a slider to move through
 * it. It is for the design review.
 */
export function UniverseTimelapse({
	sky,
}: {
	/** Draws the sky of an installation. */
	sky: (sites: SkySite[]) => ReactNode;
}) {
	const [step, setStep] = useState(0);
	const [playing, setPlaying] = useState(false);
	const count = steps[step] as number;
	const sites = useMemo(() => installationOf(count), [count]);

	// While it plays, it moves on a step each second, and stops at the last.
	useEffect(() => {
		if (!playing) {
			return;
		}
		if (step + 1 >= steps.length) {
			setPlaying(false);
			return;
		}
		const timer = window.setTimeout(() => setStep(step + 1), 1000);
		return () => window.clearTimeout(timer);
	}, [playing, step]);

	const apps = sites.reduce((n, s) => n + s.applications.length, 0);
	const handlers = sites.reduce(
		(n, s) => n + s.applications.reduce((m, a) => m + a.handlers.length, 0),
		0,
	);
	const named = sites.filter((s) => s.site !== undefined).length;

	return (
		<div className="grid gap-3">
			<div className="flex flex-wrap items-center gap-4 text-sm">
				<button
					type="button"
					className="min-w-20 cursor-pointer rounded-control border border-line bg-panel px-3 py-1.5 text-fg-soft hover:border-line-strong"
					onClick={() => {
						if (!playing && step + 1 >= steps.length) {
							setStep(0);
						}
						setPlaying(!playing);
					}}
				>
					{playing ? "Pause" : "Play"}
				</button>
				<input
					type="range"
					aria-label="Size of the installation"
					min={0}
					max={steps.length - 1}
					value={step}
					onChange={(e) => {
						setPlaying(false);
						setStep(Number(e.target.value));
					}}
					className="min-w-48 flex-1"
				/>
				<span className="text-muted tabular-nums">
					{apps} {nounFor(apps, "application", "applications")}, {named}{" "}
					{nounFor(named, "site", "sites")}, {handlers}{" "}
					{nounFor(handlers, "handler", "handlers")}
				</span>
			</div>
			{sky(sites)}
		</div>
	);
}
