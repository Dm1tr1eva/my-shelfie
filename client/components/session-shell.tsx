import { LogoMark } from "@/components/logo";
import { APP_NAME } from "@/lib/brand";

function Bar({ className }: { className: string }) {
  return <span className={`block rounded-md bg-beige ${className}`} />;
}

function ShelfBars() {
  return (
    <div className="flex flex-col gap-2.5 md:gap-3.5">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1.5 md:gap-2">
          <Bar className="h-[18px] w-[150px] md:h-[22px] md:w-[220px]" />
          <Bar className="h-2.5 w-[100px] md:h-3 md:w-[140px]" />
        </div>
        <Bar className="h-1.5 w-[70px] md:w-[110px]" />
      </div>
      <div className="grid grid-cols-4 gap-2 md:grid-cols-6 md:gap-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={`flex-col gap-2 ${index < 4 ? "flex" : "hidden md:flex"}`}>
            <Bar className="aspect-[2/3] w-full" />
            <Bar className="hidden h-3 w-4/5 md:block" />
            <Bar className="hidden h-2.5 w-1/2 md:block" />
          </div>
        ))}
      </div>
      <span className="block h-2 rounded-sm bg-mist md:h-2.5" />
    </div>
  );
}

export function SessionShell() {
  return (
    <div aria-hidden="true" className="flex max-h-dvh flex-1 flex-col overflow-hidden">
      <header className="flex h-header shrink-0 items-center bg-navy text-page md:h-[68px]">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 md:px-8">
          <span className="inline-flex items-center gap-1.5 font-serif text-[21px] font-bold md:text-2xl">
            <LogoMark className="h-[30px] w-[30px] shrink-0 md:h-[34px] md:w-[34px]" />
            {APP_NAME}
          </span>
          <span className="hidden gap-3 md:flex">
            <span className="h-3.5 w-24 rounded-md bg-mist/25" />
            <span className="h-3.5 w-[70px] rounded-md bg-mist/25" />
          </span>
          <span className="flex items-center gap-2.5">
            <span className="hidden h-10 w-[150px] rounded-control bg-beige/35 md:block" />
            <span className="h-[34px] w-[34px] rounded-full bg-slate/50 md:h-10 md:w-10" />
          </span>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-[22px] px-4 py-[18px] md:gap-9 md:px-8 md:py-9">
        <div className="flex flex-col gap-[22px] md:flex-row md:items-center md:justify-between">
          <Bar className="h-8 w-[180px] md:h-10 md:w-[260px]" />
          <Bar className="h-12 w-full rounded-control md:h-11 md:w-80" />
        </div>
        <ShelfBars />
        <ShelfBars />
        <ShelfBars />
      </div>
    </div>
  );
}
