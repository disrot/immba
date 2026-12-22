"use client";

/**
 * @author: @kokonutui
 * @description: Inline Alert
 * @version: 1.0.0
 * @date: 2026-11-08
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 */

import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Rocket,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface AlertCheck {
  name: string;
  /** Why it failed, shown under the name. */
  detail?: string;
  ok: boolean;
}

export interface AlertWords {
  blocked?: string;
  blockedDetail?: (failed: number, total: number) => string;
  running?: string;
  runningDetail?: (left: number) => string;
  ready?: string;
  readyDetail?: (total: number) => string;
  retry?: string;
  hide?: string;
  show?: string;
  failed?: string;
  runningStatus?: string;
  passed?: string;
}

export interface InlineAlertProps {
  checks?: AlertCheck[];
  /** Where the checks ran, shown in the message. */
  target?: string;
  /** ms each failed check takes to pass again. */
  retryMs?: number;
  onDeploy?: () => void;
  /** When set, retry reads these checks instead of marking every row passed. */
  onRecheck?: () => AlertCheck[];
  /** `null` hides the deploy button. An object replaces it. */
  passedAction?: { label: string; onClick: () => void } | null;
  words?: AlertWords;
  className?: string;
}

const DEMO_CHECKS: AlertCheck[] = [
  { name: "Build", ok: true },
  { name: "Unit tests", detail: "3 failing in auth.test.ts", ok: false },
  { name: "Lint", ok: true },
  { name: "Type check", detail: "2 errors in billing.ts", ok: false },
];

type Phase = "failed" | "retrying" | "passed" | "deploying" | "deployed";

const ICON_TONE: Record<Phase, string> = {
  failed: "bg-destructive",
  retrying: "bg-muted-foreground",
  passed: "bg-success",
  deploying: "bg-success",
  deployed: "bg-success",
};

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const DEPLOY_MS = 1400;

export default function InlineAlert({
  checks: initialChecks = DEMO_CHECKS,
  target = "main · 4f2a91c",
  retryMs = 900,
  onDeploy,
  onRecheck,
  passedAction,
  words,
  className,
}: InlineAlertProps) {
  const allPass = initialChecks.every((c) => c.ok);
  const [checks, setChecks] = useState(initialChecks);
  const [running, setRunning] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(allPass ? "passed" : "failed");
  const [open, setOpen] = useState(true);
  const [visible, setVisible] = useState(true);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const failed = checks.filter((c) => !c.ok);
  const passedShare = checks.length ? (checks.length - failed.length) / checks.length : 1;
  const signature = initialChecks
    .map((check) => `${check.name}\0${check.ok ? 1 : 0}\0${check.detail ?? ""}`)
    .join("\n");
  const seen = useRef(signature);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    if (seen.current === signature || phaseRef.current === "retrying") return;
    seen.current = signature;
    setChecks(initialChecks);
    setRunning(null);
    setPhase(initialChecks.length > 0 && initialChecks.every((check) => check.ok) ? "passed" : "failed");
    setVisible(true);
  }, [signature, initialChecks]);

  // Re-run the failed checks one after another. A live recheck keeps a row failed when it still fails.
  const retry = () => {
    setPhase("retrying");
    setOpen(true);
    const fresh = onRecheck?.() ?? null;
    const queue = failed.map((c) => c.name);
    const apply = (name: string, row: AlertCheck) => {
      if (!fresh) return { ...row, ok: true, detail: undefined };
      return fresh.find((item) => item.name === name) ?? row;
    };
    const step = (i: number) => {
      if (i >= queue.length) {
        setRunning(null);
        if (fresh) setChecks(fresh);
        else setChecks((all) => all.map((row) => ({ ...row, ok: true, detail: undefined })));
        setPhase(!fresh || fresh.every((row) => row.ok) ? "passed" : "failed");
        return;
      }
      setRunning(queue[i]);
      timer.current = window.setTimeout(() => {
        setChecks((all) => all.map((row) => (row.name === queue[i] ? apply(queue[i], row) : row)));
        step(i + 1);
      }, retryMs);
    };
    step(0);
  };

  const deploy = () => {
    setPhase("deploying");
    timer.current = window.setTimeout(() => {
      setPhase("deployed");
      setOpen(false);
      onDeploy?.();
    }, DEPLOY_MS);
  };

  const reset = () => {
    window.clearTimeout(timer.current);
    setChecks(initialChecks);
    setRunning(null);
    setPhase(allPass ? "passed" : "failed");
    setOpen(true);
    setVisible(true);
  };

  const copy: Record<Phase, [string, string]> = {
    failed: [
      words?.blocked ?? "Deploy blocked",
      words?.blockedDetail?.(failed.length, checks.length) ??
        `${failed.length} of ${checks.length} checks failed on ${target}`,
    ],
    retrying: [
      words?.running ?? "Running checks again",
      words?.runningDetail?.(failed.length) ?? `${failed.length} left on ${target}`,
    ],
    passed: [
      words?.ready ?? "Ready to deploy",
      words?.readyDetail?.(checks.length) ?? `All ${checks.length} checks passed`,
    ],
    deploying: ["Deploying", "Uploading to production"],
    deployed: ["Deployed", "Live on production · just now"],
  };
  const [title, message] = copy[phase];
  // Green wipes in as checks pass; it stays put once they all have.
  let green = 0;
  if (phase === "retrying") {
    green = passedShare;
  } else if (phase !== "failed") {
    green = 1;
  }
  const showChecks = phase !== "deployed";

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("w-full max-w-md", className)}>
        <AnimatePresence initial={false} mode="popLayout">
          {visible ? (
            <motion.div
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="relative overflow-hidden rounded-2xl text-foreground dark:text-inverse"
              exit={{
                opacity: 0,
                y: -4,
                scale: 0.98,
                transition: { duration: 0.15 },
              }}
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              key="alert"
              role={phase === "failed" ? "alert" : "status"}
              transition={{ duration: 0.25, ease: EASE_OUT }}
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl border border-destructive/30 bg-destructive/10 dark:border-destructive/40 dark:bg-destructive/20"
              />
              <motion.div
                animate={{ clipPath: `inset(0% ${(1 - green) * 100}% 0% 0%)` }}
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl border border-success/30 bg-success/10 dark:border-success/40 dark:bg-success/20"
                initial={false}
                transition={{ duration: 0.6, ease: EASE_OUT }}
              />

              <div className="relative flex gap-3 p-4">
                <span
                  className={cn(
                    "relative flex size-7 shrink-0 items-center justify-center rounded-full text-inverse transition-colors duration-300",
                    ICON_TONE[phase]
                  )}
                >
                  <AnimatePresence initial={false} mode="popLayout">
                    <motion.span
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.8, filter: "blur(2px)" }}
                      initial={{ opacity: 0, scale: 0.8, filter: "blur(2px)" }}
                      key={phase === "deploying" ? "passed" : phase}
                      transition={{ duration: 0.2, ease: EASE_OUT }}
                    >
                      <PhaseIcon phase={phase} />
                    </motion.span>
                  </AnimatePresence>
                </span>

                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <div aria-live="polite" className="relative min-w-0">
                      <AnimatePresence initial={false} mode="popLayout">
                        <motion.div
                          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                          exit={{ opacity: 0, y: -4, filter: "blur(2px)" }}
                          initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                          key={`${title}${message}`}
                          transition={{ duration: 0.2, ease: EASE_OUT }}
                        >
                          <p className="font-semibold text-[14.5px] leading-5">
                            {title}
                          </p>
                          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums dark:text-muted-foreground">
                            {message}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                    <button
                      aria-label="Dismiss"
                      className="-mt-1 -mr-1 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-hidden transition-colors duration-150 hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:bg-foreground/10 dark:text-muted-foreground dark:active:bg-card/20 dark:hover:bg-card/10 dark:hover:text-inverse"
                      onClick={() => setVisible(false)}
                      type="button"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {showChecks && open && (
                      <motion.ul
                        animate={{
                          height: "auto",
                          opacity: 1,
                          transition: {
                            height: { duration: 0.3, ease: EASE_OUT },
                            opacity: { duration: 0.2, delay: 0.08 },
                          },
                        }}
                        className="overflow-hidden"
                        exit={{
                          height: 0,
                          opacity: 0,
                          transition: {
                            height: { duration: 0.25, ease: EASE_OUT },
                            opacity: { duration: 0.12 },
                          },
                        }}
                        initial={{ height: 0, opacity: 0 }}
                      >
                        {checks.map((check) => (
                          <CheckRow
                            check={check}
                            key={check.name}
                            labels={words}
                            running={running === check.name}
                          />
                        ))}
                      </motion.ul>
                    )}
                  </AnimatePresence>

                  <AnimatePresence initial={false}>
                    {phase !== "deploying" && phase !== "deployed" && (
                      <motion.div
                        animate={{ height: "auto", opacity: 1 }}
                        className="overflow-hidden"
                        exit={{ height: 0, opacity: 0 }}
                        initial={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                      >
                        <div className="flex items-center gap-2 pt-3">
                          {phase === "failed" && (
                            <AlertButton onClick={retry} primary>
                              {words?.retry ?? `Retry ${failed.length} failed`}
                            </AlertButton>
                          )}
                          {phase === "passed" && passedAction !== null && (
                            <AlertButton onClick={passedAction ? passedAction.onClick : deploy} primary>
                              {passedAction ? null : <Rocket aria-hidden="true" className="size-3.5" />}
                              {passedAction ? passedAction.label : "Deploy"}
                            </AlertButton>
                          )}
                          <AlertButton
                            ariaExpanded={open}
                            onClick={() => setOpen(!open)}
                          >
                            {open ? (words?.hide ?? "Hide checks") : (words?.show ?? "Show checks")}
                            <ChevronDown
                              aria-hidden="true"
                              className={cn(
                                "size-3.5 transition-transform duration-200",
                                open && "rotate-180"
                              )}
                            />
                          </AlertButton>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Deploy progress runs along the bottom edge. */}
              <AnimatePresence>
                {phase === "deploying" && (
                  <motion.span
                    animate={{ scaleX: 1 }}
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-success"
                    exit={{ opacity: 0, transition: { duration: 0.3 } }}
                    initial={{ scaleX: 0 }}
                    transition={{
                      duration: DEPLOY_MS / 1000,
                      ease: [0.33, 0.6, 0.4, 1],
                    }}
                  />
                )}
              </AnimatePresence>
            </motion.div>
          ) : (
            <motion.button
              animate={{ opacity: 1 }}
              className="h-10 w-full rounded-2xl border border-border border-dashed text-[13px] text-muted-foreground outline-hidden transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 dark:border-border dark:text-muted-foreground dark:hover:text-inverse"
              initial={{ opacity: 0 }}
              key="restore"
              onClick={reset}
              transition={{ duration: 0.2, delay: 0.1 }}
              type="button"
            >
              Bring the alert back
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

function PhaseIcon({ phase }: { phase: Phase }) {
  if (phase === "retrying") {
    return <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />;
  }
  if (phase === "deployed") {
    return <Rocket aria-hidden="true" className="size-4" />;
  }
  if (phase === "passed" || phase === "deploying") {
    return <CircleCheck aria-hidden="true" className="size-4" />;
  }
  return <CircleAlert aria-hidden="true" className="size-4" />;
}

function CheckRow({
  check,
  running,
  labels,
}: {
  check: AlertCheck;
  running: boolean;
  labels?: AlertWords;
}) {
  let code: "Failed" | "Running" | "Passed" = "Failed";
  let status = labels?.failed ?? "Failed";
  if (running) {
    code = "Running";
    status = labels?.runningStatus ?? "Running";
  } else if (check.ok) {
    code = "Passed";
    status = labels?.passed ?? "Passed";
  }
  return (
    <li className="flex items-start gap-3 pt-3 first:pt-3">
      <span className="relative mt-1 flex size-4 shrink-0 items-center justify-center">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            className="flex"
            exit={{ opacity: 0, scale: 0.8, filter: "blur(2px)" }}
            initial={{ opacity: 0, scale: 0.8, filter: "blur(2px)" }}
            key={code}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            <CheckGlyph status={code} />
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="min-w-0 flex-1 text-[13px]">
        <span className="flex items-center justify-between gap-2">
          <span className="font-medium">{check.name}</span>
          <span className="relative text-[12px] text-muted-foreground dark:text-muted-foreground">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                animate={{ opacity: 1, y: 0 }}
                className="block"
                exit={{ opacity: 0, y: -4 }}
                initial={{ opacity: 0, y: 4 }}
                key={status}
                transition={{ duration: 0.18, ease: EASE_OUT }}
              >
                {status}
              </motion.span>
            </AnimatePresence>
          </span>
        </span>
        <AnimatePresence initial={false}>
          {check.detail && (
            <motion.span
              animate={{ height: "auto", opacity: 1 }}
              className="block overflow-hidden"
              exit={{
                height: 0,
                opacity: 0,
                transition: {
                  height: { duration: 0.25, ease: EASE_OUT },
                  opacity: { duration: 0.12 },
                },
              }}
              initial={{ height: 0, opacity: 0 }}
            >
              <span
                className={cn(
                  "block font-mono text-[11.5px] text-muted-foreground transition-opacity duration-200 dark:text-muted-foreground",
                  running && "opacity-50"
                )}
              >
                {check.detail}
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </li>
  );
}

function CheckGlyph({ status }: { status: string }) {
  if (status === "Running") {
    return (
      <LoaderCircle
        aria-hidden="true"
        className="size-4 animate-spin text-muted-foreground"
      />
    );
  }
  if (status === "Passed") {
    return (
      <svg
        aria-hidden="true"
        className="size-4 text-success"
        fill="none"
        viewBox="0 0 16 16"
      >
        <circle cx={8} cy={8} fill="currentColor" opacity={0.15} r={8} />
        <motion.path
          animate={{ pathLength: 1 }}
          d="M5 8.2l2 2 4-4.2"
          initial={{ pathLength: 0 }}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.8}
          transition={{ duration: 0.25, delay: 0.05, ease: EASE_OUT }}
        />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="size-4 text-destructive"
      fill="none"
      viewBox="0 0 16 16"
    >
      <circle cx={8} cy={8} fill="currentColor" opacity={0.15} r={8} />
      <path
        d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth={1.8}
      />
    </svg>
  );
}

function AlertButton({
  onClick,
  primary,
  ariaExpanded,
  children,
}: {
  onClick: () => void;
  primary?: boolean;
  ariaExpanded?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      aria-expanded={ariaExpanded}
      className={cn(
        "flex h-8 items-center gap-2 rounded-full px-3 font-medium text-[12.5px] outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/50",
        primary
          ? "bg-foreground text-inverse hover:bg-foreground active:bg-foreground dark:bg-card dark:text-foreground dark:active:bg-muted dark:hover:bg-muted"
          : "bg-foreground/5 hover:bg-foreground/10 active:bg-foreground/15 dark:bg-card/10 dark:active:bg-card/20 dark:hover:bg-card/15"
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}
