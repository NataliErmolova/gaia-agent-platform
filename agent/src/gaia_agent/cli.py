"""``gaia-agent`` command line."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys

from .demo_support import SimulatedUser, base_url, default_mandate
from .loop import Agent, RunReport
from .providers import MISTAKES, make_provider
from .transport import McpTransport, RestClient


def _mistakes(value: str | None) -> set[str]:
    return {m.strip() for m in value.split(",") if m.strip()} if value else set()


def print_report(r: RunReport) -> None:
    print("\n=== Summary ===")
    print(f"run:      {r.run_id}")
    print(f"outcome:  {r.outcome}")
    print(f"actions:  {r.actions}, blocked by the Control Tower: {len(r.blocked)}")
    if r.by_rule:
        print("blocked by rule: " + ", ".join(f"{k}×{v}" for k, v in sorted(r.by_rule.items())))
    if r.caught_by_precheck:
        print("fixed before acting (precheck): " + ", ".join(f"{k}×{v}" for k, v in sorted(r.caught_by_precheck.items())))
    if r.messages:
        print("messages to the user:")
        for m in r.messages:
            print(f"  > {m}")


async def _run(args: argparse.Namespace, mandate_id: str, user: SimulatedUser | None) -> RunReport:
    provider = make_provider(args.provider, _mistakes(args.mistakes))
    async with McpTransport(f"{args.url}/mcp") as tools:
        agent = Agent(
            tools,
            provider,
            prefer=args.prefer,
            careful=not args.no_precheck,
            poll_interval=args.poll_interval,
            on_user_approval=user.on_user_approval if user else None,
            on_payment_created=user.on_payment_created if user else None,
            on_signing=user.on_signing if user else None,
            on_poll=user.on_poll if user else None,
            on_start=user.on_start if user else None,
            before_payment=user.before_payment if user else None,
            log=print,
        )
        print(f"Agent ({provider.name}) working on mandate {mandate_id}")
        report = await agent.run(mandate_id)
        if user:
            await user.after_run(report.run_id, report.outcome)
        return report


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="gaia-agent", description="Delegated-shopping agent behind the TBC Control Tower.")
    p.add_argument("--url", default=base_url(), help="Control Tower base URL (env CONTROL_TOWER_URL)")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--provider", default=None, help="scripted | anthropic | openai (env LLM_PROVIDER, default scripted)")
        sp.add_argument("--mistakes", default=None, help=f"scripted only, comma list of: {', '.join(MISTAKES)}")
        sp.add_argument("--prefer", choices=["card", "installment"], default=None)
        sp.add_argument("--no-precheck", action="store_true", help="skip the agent's own prechecks (shows raw catching)")
        sp.add_argument("--poll-interval", type=float, default=1.0)

    run = sub.add_parser("run", help="run the agent on an existing mandate")
    run.add_argument("--mandate", required=True)
    common(run)

    demo = sub.add_parser("demo", help="create a mandate, run the agent, play the user's phone and the simulated bank")
    common(demo)
    demo.add_argument("--method", choices=["card", "installment", "both"], default="card")
    demo.add_argument("--auto-buy-limit", type=float, default=200)
    demo.add_argument("--reject", action="store_true", help="the user taps 'Do not buy'")
    demo.add_argument("--decline-card", action="store_true", help="the simulated card is declined")
    demo.add_argument("--scenario", choices=["declined", "bank_terms", "price_change", "sold_out", "refund"], default=None,
                      help="play an event around the agent (split needs two agents: use the runner)")
    demo.add_argument("--lang", choices=["en", "ka"], default="en")

    serve = sub.add_parser("serve", help="HTTP service that starts paced runs for the demo website")
    serve.add_argument("--host", default="0.0.0.0")
    serve.add_argument("--port", type=int, default=5090)

    args = p.parse_args(argv)
    args.url = args.url.rstrip("/")
    if args.cmd == "serve":
        from .runner import serve as run_server

        run_server(args.host, args.port, args.url)
        return 0
    try:
        if args.cmd == "run":
            report = asyncio.run(_run(args, args.mandate, None))
        else:
            rest = RestClient(args.url)
            if args.prefer is None and args.method != "both":
                args.prefer = args.method
            if args.scenario == "declined" or args.decline_card:
                args.method, args.prefer = "both", "card"
            mandate = rest.create_mandate(default_mandate(args.method, auto_buy_limit=args.auto_buy_limit, lang=args.lang))
            print(f"User signed mandate {mandate['id']}:\n  \"{mandate.get('terms', mandate).get('instruction', '')}\"")
            user = SimulatedUser(rest, approve=not args.reject, decline_card=args.decline_card,
                                 scenarios={args.scenario} if args.scenario else None)
            report = asyncio.run(_run(args, mandate["id"], user))
            print(f"\nDashboard: run {report.run_id} (open the Runs page)")
    except Exception as e:  # surfaced plainly for the CLI user
        print(f"error: {type(e).__name__}: {e}", file=sys.stderr)
        return 2
    print_report(report)
    if args.cmd == "demo":
        print(json.dumps({"run_id": report.run_id, "outcome": report.outcome}))
    return 0 if report.outcome == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
