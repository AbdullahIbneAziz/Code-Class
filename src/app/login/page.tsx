import { Logo } from "@/components/ui/Logo";
import LoginForm from "./LoginForm";

export const metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col bg-page md:flex-row">
      <section
        className="order-last flex flex-1 flex-col gap-6 overflow-hidden border-t-2 border-outline bg-brand px-6 py-8 text-white sm:gap-10 sm:px-12 sm:py-12 md:order-first md:basis-1/2 md:border-t-0 md:border-r-2"
        style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.22) 1.4px, transparent 1.4px)", backgroundSize: "24px 24px" }}
      >
        <Logo size="lg" onDark />
        <h1 className="max-w-xl font-display text-4xl font-extrabold leading-[1] tracking-[-0.035em] [overflow-wrap:anywhere] sm:text-6xl lg:text-7xl">
          Practise a little,{" "}
          <span className="rounded-[10px] bg-sun px-2 text-on-fill [box-decoration-break:clone]">every day.</span>
        </h1>
        <p className="max-w-md text-lg leading-normal text-[#E3E9FF] sm:text-xl">
          Python and competitive programming homework, lectures and feedback. One place for students, parents and your
          teacher.
        </p>
        <div aria-hidden="true" className="relative hidden max-w-md pb-9 sm:block">
          <div className="overflow-hidden rounded-2xl border-2 border-[#0E1A3A] bg-[#0E1A3A] shadow-hard">
            <div className="flex items-center justify-between bg-[#17254A] px-4 py-2.5 font-mono text-[13px] text-[#A9B4D6]">
              <span>hw4_3.ipynb</span>
              <span>In [3]</span>
            </div>
            <pre className="m-0 px-5 py-4 font-mono text-base leading-[1.7] text-[#E3E9FF]">
              <span className="text-[#7AA2FF]">total</span> = <span className="text-[#FF9F6B]">0</span>
              {"\n"}
              <span className="text-[#FF8FB1]">for</span> n <span className="text-[#FF8FB1]">in</span>{" "}
              <span className="text-[#5EE2A0]">range</span>(<span className="text-[#FF9F6B]">2</span>,{" "}
              <span className="text-[#FF9F6B]">101</span>, <span className="text-[#FF9F6B]">2</span>):
              {"\n"}
              {"    total += n\n"}
              <span className="text-[#5EE2A0]">print</span>(<span className="text-[#FFD23F]">&quot;Total:&quot;</span>, total)
            </pre>
            <div className="px-5 pb-4 pt-1 font-mono text-[15px] text-[#5EE2A0]">Total: 2550</div>
          </div>
          <div className="absolute -right-2 bottom-0 flex items-center gap-3 rounded-[14px] border-2 border-[#0E1A3A] bg-white px-4 py-3 text-[#0E1A3A] shadow-hard">
            <span className="flex size-[34px] items-center justify-center rounded-full border-2 border-[#0E1A3A] bg-[#2FBF71]">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12l5 5 9-10" fill="none" stroke="#0E1A3A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-bold">Handed in on time</span>
              <span className="text-[13px] text-[#4A5574]">Sun 25 Oct, 14:35 UK</span>
            </span>
          </div>
        </div>
      </section>
      <section className="order-first flex flex-1 items-center justify-center px-4 py-10 sm:px-6 md:order-last md:basis-1/2 md:py-12">
        <div className="flex w-full max-w-110 flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-ink sm:text-[44px]">Welcome back</h2>
            <p className="text-lg text-muted">Log in with the username your teacher sent you.</p>
          </div>
          <LoginForm />
          <div className="flex items-start gap-3 rounded-[14px] border-2 border-dashed border-faint bg-surface p-4">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 flex-none">
              <path d="M4 5h16v11H9l-5 4z" fill="#FFD23F" stroke="var(--cc-outline)" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            <p className="text-[15px] leading-normal text-secondary">
              <strong>Forgot your password?</strong> Message your teacher on WhatsApp. They&apos;ll reset it and you&apos;ll
              choose a new one when you log in.
            </p>
          </div>
          <p className="text-sm text-muted">There&apos;s no sign-up. Accounts are made by your teacher.</p>
        </div>
      </section>
    </main>
  );
}
