import type { ReactNode } from "react";
import { useActions, useGameState } from "../app/useGameStore";
import { RadicalBadge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PRODUCT_NAME } from "../data/registry";
import { activeRunInProgress } from "../state/selectors";

function Section({ index, title, children }: { index: number; title: string; children: ReactNode }) {
  return (
    <section
      className="playbook__section panel stack enter"
      style={{ animationDelay: `calc(var(--gs-stagger-ms) * ${index})` }}
      aria-labelledby={`pb-${index}`}
    >
      <span className="eyebrow num">0{index + 1}</span>
      <h2 id={`pb-${index}`}>{title}</h2>
      {children}
    </section>
  );
}

function Callout({ children }: { children: ReactNode }) {
  return <p className="callout mono">{children}</p>;
}

/**
 * The Operator's Playbook: a 60-second guide reachable from every screen.
 * Opening it never touches the run; "Return to War Room" resumes exactly where the player left off.
 */
export function Playbook() {
  const s = useGameState();
  const a = useActions();
  const active = activeRunInProgress(s);
  return (
    <main className="playbook stack" aria-label="Operator's Playbook">
      <div className="row">
        <div className="stack">
          <span className="eyebrow">The Operator's Playbook · 60 seconds</span>
          <h1>How to play {PRODUCT_NAME}</h1>
        </div>
        <span className="spacer" />
        {active && <Button variant="primary" onClick={a.closePlaybook} data-testid="playbook-return">Return to War Room</Button>}
        {!active && <Button variant="ghost" onClick={a.closePlaybook}>Back</Button>}
      </div>

      <Section index={0} title="Two kinds of case">
        <p className="prose">
          <strong>Turnaround Cases</strong> (Google Reader, Quibi, Stadia) put you inside a product history buried. Your job is to find the
          decision that could have saved it, or to learn why nothing could.
        </p>
        <p className="prose">
          <strong>Contrarian Gauntlets</strong> (Amazon, FedEx, Uber) put you behind a bet the market hated. Your job is to survive the
          doubters long enough for the thesis to pay.
        </p>
      </Section>

      <Section index={1} title="Three tiers of variables">
        <ul className="prose playbook__list">
          <li><strong>Locked World.</strong> Sourced history fires on schedule. A lock card means you cannot change it, only prepare for it.</li>
          <li><strong>Influenceable Pressures.</strong> Spend Political Capital tokens to tilt the odds on regulators, rivals and the board.</li>
          <li><strong>Your 3-Move Hand.</strong> Draft up to three moves a turn. A move marked <RadicalBadge /> is a radical bet: wider swings, real upside.</li>
        </ul>
      </Section>

      <Section index={2} title="The turn loop">
        <ol className="prose playbook__list">
          <li><strong>Briefing.</strong> Read the period, the locked events and any weak signal.</li>
          <li><strong>Advisors.</strong> Two consults per turn. They know only what was knowable then, never what happens next.</li>
          <li><strong>Draft.</strong> Pick up to three moves you can afford.</li>
          <li><strong>Resolve.</strong> Each move rolls a d100 against its odds band.</li>
          <li><strong>Kill check.</strong> Fall below the kill line and you get one pitch per run to survive. A second breach ends the run.</li>
          <li><strong>Backtest or rewind.</strong> Replay from any checkpoint, or test your plan across 1,000 histories.</li>
        </ol>
        <Callout>Corporate GM · Sponsor Support = EVA residual + fit − macro drag</Callout>
        <Callout>Startup CEO · meter = min(Board Confidence, Runway Turns × 20)</Callout>
      </Section>

      <Section index={3} title="Reading the Monte Carlo Lab">
        <ul className="prose playbook__list">
          <li><strong>Fan chart.</strong> The band runs from P10 to P90, with the median P50 line through it.</li>
          <li><strong>Dashed line.</strong> What really happened.</li>
          <li><strong>Kill line.</strong> The threshold your meter must stay above.</li>
          <li><strong>Tornado.</strong> Which moves and events swing survival the most.</li>
          <li><strong>Outcome vs Decision Quality.</strong> A good result from a bad call still scores as a bad call.</li>
        </ul>
        <Callout>Hindsight Flag · +1 Pol. Cap · −15 odds · 0 decision quality</Callout>
      </Section>

      <Section index={4} title="Start now">
        <div className="row playbook__launchers">
          <Button variant="primary" onClick={() => { a.setBlindMode(false); a.quickStart("reader", "C2", "tutorial"); }} data-testid="quick-tutorial">Start Guided Tutorial (Google Reader C2)</Button>
          <Button onClick={() => { a.setBlindMode(false); a.quickStart("amazon", "C1", "standard"); }} data-testid="quick-gauntlet">Try Contrarian Gauntlet (Amazon C1)</Button>
          {active && <Button variant="ghost" onClick={a.closePlaybook}>Return to Active Run</Button>}
        </div>
      </Section>
    </main>
  );
}
