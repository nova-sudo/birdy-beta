"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, Skeleton } from "@/components/by";
import { apiRequest } from "@/lib/api";
import { browserTimezone, isIntakeOpen, resumeStep } from "@/lib/intake";
import { ADMIN_HOME, setSetupLock } from "@/lib/session";
import { AccountStep } from "./account-step";
import { IntakeShell } from "./intake-shell";
import { ConfirmStep } from "./confirm-step";
import { DoneStep } from "./done-step";
import { IntegrationsStep } from "./integrations-step";
import { ReadingStep } from "./reading-step";
import { ShareStep } from "./share-step";
import { SourcesSection } from "./sources-section";
import { useIntake } from "./use-intake";

function signedIn() {
  try {
    const raw = localStorage.getItem("user_authenticated");
    if (!raw) return false;
    const { value, expires_at } = JSON.parse(raw);
    return value === true && new Date() < new Date(expires_at);
  } catch {
    return false;
  }
}

function storedUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

/**
 * /start: the one way in for a new agency. Signed out, it shows the account card. Signed in, it
 * sends anyone who doesn't belong here on (admins to the console, finished accounts to the app,
 * accounts on the old setup or released to checkout to /welcome) and otherwise runs the intake.
 */
export function StartPage() {
  const router = useRouter();
  const [phase, setPhase] = useState("checking"); // checking | account | intake
  const [fresh, setFresh] = useState(null); // the account just created here

  useEffect(() => {
    if (!signedIn()) {
      setPhase("account");
      return;
    }
    let live = true;
    (async () => {
      try {
        const res = await apiRequest("/api/onboarding/status");
        const ob = res.ok ? await res.json() : null;
        if (!live) return;
        if (ob?.admin) return router.replace(ADMIN_HOME);
        // An account with no intake that never started the old setup is new: it starts the intake here.
        const untouched = ob && !ob.intake_status && !ob.completed && !ob.step && !Object.keys(ob.data || {}).length;
        if (ob && !untouched && !isIntakeOpen(ob.intake_status)) {
          if (ob.intake_status === "setup_done" || !ob.completed || ob.needs_plan) return router.replace("/welcome");
          return router.replace("/clients");
        }
        setPhase("intake");
      } catch {
        if (live) setPhase("intake");
      }
    })();
    return () => { live = false; };
  }, [router]);

  if (phase === "checking") return <Loading />;
  if (phase === "account") {
    return (
      <AccountStep
        onCreated={(user) => {
          setFresh(user);
          setPhase("intake");
        }}
      />
    );
  }
  return <IntakeFlow fresh={fresh} />;
}

function Loading() {
  return (
    <div className="mx-auto mt-24 flex w-full max-w-[632px] flex-col gap-4 px-4">
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function IntakeFlow({ fresh }) {
  const router = useRouter();
  const { intake, adopt, loadError, reload, update, flush, saving, error } = useIntake();
  const [step, setStep] = useState(null);
  const [moving, setMoving] = useState(false);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState(null);
  const [finishError, setFinishError] = useState(null);
  const seeded = useRef(false);
  const notNew = loadError?.code === "not_new";

  // An account that isn't new has no intake (the server refuses one): it carries on in the app.
  useEffect(() => {
    if (notNew) router.replace("/welcome");
  }, [notNew, router]);

  // Hold the app on /start while the intake is open, and fill what we already know.
  useEffect(() => {
    if (!intake) return;
    if (step === null) setStep(resumeStep(intake));
    setSetupLock(intake.status !== "setup_done");
    if (seeded.current) return;
    seeded.current = true;
    const b = intake.basics || {};
    const user = storedUser();
    const seed = {};
    if (!b.contact_email && (fresh?.email || user?.email)) seed.contact_email = fresh?.email || user.email;
    if (!b.contact_name && (fresh?.name || user?.name)) seed.contact_name = fresh?.name || user.name;
    if (!b.timezone) seed.timezone = browserTimezone();
    if (!b.currency) seed.currency = "GBP";
    if (Object.keys(seed).length) update({ basics: seed });
  }, [intake, step, fresh, update]);

  if (notNew) return <Loading />;
  if (loadError) {
    return (
      <IntakeShell step="share">
        <Notice tone="danger" action={<Button size="sm" onClick={reload}>Try again</Button>}>We couldn&rsquo;t load your setup. Please try again.</Notice>
      </IntakeShell>
    );
  }
  if (!intake || step === null) return <Loading />;

  const go = async (to) => {
    setMoving(true);
    try {
      if (to !== "done") update({ step: to });
      await flush();
      setStep(to);
      window.scrollTo({ top: 0 });
    } catch {
      /* the step's own notice shows the save error */
    } finally {
      setMoving(false);
    }
  };

  // Share -> (Reading) -> Integrations. Without docs there is nothing to read.
  const afterShare = async () => {
    setReadError(null);
    if (intake.mode === "none") return go("integrations");
    try {
      await flush();
    } catch {
      return;
    }
    setReading(true);
  };

  const readingDone = async (ok) => {
    if (ok === "skip") {
      setReading(false);
      return go("integrations");
    }
    if (!ok) {
      setReading(false);
      setReadError("We couldn't finish reading just now. Please try again in a moment.");
      return;
    }
    await reload();
    setReading(false);
    go("integrations");
  };

  const finish = async () => {
    setFinishError(null);
    setMoving(true);
    try {
      await flush();
      const res = await apiRequest("/api/intake/finish", { method: "POST", body: JSON.stringify({ consent: true }) });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setFinishError(typeof body?.detail === "string" ? body.detail : "We couldn't finish just now. Please try again.");
        return;
      }
      adopt(body);
      setStep("done");
      window.scrollTo({ top: 0 });
    } catch {
      setFinishError("We couldn't finish just now. Please try again.");
    } finally {
      setMoving(false);
    }
  };

  if (reading) {
    return (
      <IntakeShell step="share">
        <ReadingStep intake={intake} onDone={readingDone} />
      </IntakeShell>
    );
  }

  return (
    <IntakeShell step={step}>
      {step === "share" && (
        <ShareStep
          intake={intake}
          update={update}
          busy={moving || saving}
          saveError={error}
          sourceCount={(intake.sources || []).length}
          sources={<SourcesSection intake={intake} setIntake={adopt} />}
          readError={readError}
          onContinue={afterShare}
        />
      )}
      {step === "integrations" && (
        <IntegrationsStep intake={intake} update={update} flush={flush} busy={moving} onContinue={() => go("confirm")} />
      )}
      {step === "confirm" && (
        <ConfirmStep
          intake={intake}
          update={update}
          busy={moving}
          finishError={finishError || (error ? "We couldn't save just now. Please try again." : null)}
          sources={<SourcesSection intake={intake} setIntake={adopt} />}
          onBack={() => go("integrations")}
          onFinish={finish}
        />
      )}
      {step === "done" && <DoneStep intake={intake} onEdit={() => go("confirm")} />}
    </IntakeShell>
  );
}
