import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Picker } from "@/components/picker";
import { Notice, Wordmark } from "@/components/ui";
import { AppError } from "@/lib/errors";
import { getBoard } from "@/lib/store";
import { buildPicker, type PickerJudge } from "@/lib/views";

async function loadJudges(): Promise<{ judges: PickerJudge[]; problem: string | null }> {
  try {
    return { judges: buildPicker((await getBoard()).board), problem: null };
  } catch (error) {
    console.error("[picker]", error);
    const problem = error instanceof AppError ? error.message : "The judge list couldn't be loaded. Refresh in a moment.";
    return { judges: [], problem };
  }
}

export default async function PickerPage() {
  await connection();
  const { judges, problem } = await loadJudges();

  return (
    <div className="grid min-h-(--screen) lg:grid-cols-[minmax(360px,5fr)_7fr]">
      <header className="lg:sticky lg:top-0 lg:h-(--screen)">
        <div className="relative h-full min-h-72 overflow-hidden p-6 sm:p-10">
          <Image src="/dunes.webp" alt="" fill priority sizes="(min-width: 1024px) 42vw, 100vw" className="object-cover object-[66%_50%] max-lg:h-[150%]!" />
          <Link href="/" aria-label="HackIEEE Judges Portal home" className="relative inline-block rounded-sm">
            <Wordmark />
          </Link>
          <h1 className="relative mt-10 max-w-[14ch] text-[32px] leading-[1.15] font-medium tracking-[-0.01em] text-balance">
            Pick your name to start judging
          </h1>
          <p className="relative mt-3 max-w-[34ch] text-[15px] text-ink">Your teams and saved scores open straight away. There is no sign-in.</p>
        </div>
      </header>
      <main className="px-6 py-8 sm:px-10 lg:flex lg:flex-col lg:justify-center lg:py-10">
        {problem ? (
          <Notice title="Judging isn't ready yet">{problem}</Notice>
        ) : judges.length === 0 ? (
          <Notice title="No judges have been added yet">An organizer can add them in the admin portal.</Notice>
        ) : (
          <Picker judges={judges} />
        )}
      </main>
    </div>
  );
}
