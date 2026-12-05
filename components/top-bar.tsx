"use client";

import { Info, Keyboard, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDictionary } from "@/components/use-dictionary";
import { changeLanguage, clearEverything } from "@/lib/conversation";
import { LANGUAGE_CODES, LANGUAGES, type Language } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";

const ON_BAR = "text-primary-foreground hover:bg-primary-deep";
/** Phones show the icon only; the words stay available to screen readers. */
const ICON_ON_PHONES = "max-md:size-12 max-md:px-0";

function Shortcuts() {
  const { dict } = useDictionary();
  const rows = [
    ["Ctrl + M", dict.top.shortcutMic],
    ["Esc", dict.top.shortcutStop],
    ["/", dict.top.shortcutType],
  ] as const;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className={cn(ON_BAR, "hidden md:inline-flex")}
          aria-label={dict.top.shortcuts}
          title={dict.top.shortcuts}
        >
          <Keyboard aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={dict.top.shortcuts}>
        <p className="font-bold">{dict.top.shortcuts}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          {rows.map(([keys, label]) => (
            <div key={keys} className="contents">
              <dt><kbd className="rounded-md border border-b-2 bg-muted px-2 py-0.5 font-sans font-semibold">{keys}</kbd></dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

function Disclaimer() {
  const { dict } = useDictionary();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className={cn(ON_BAR, ICON_ON_PHONES)}>
          <Info aria-hidden />
          <span className="max-md:sr-only">{dict.top.disclaimer}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{dict.top.disclaimerTitle}</DialogTitle>
        <DialogDescription>{dict.disclaimer}</DialogDescription>
        <p>{dict.app.notGovernment}</p>
        <p>{dict.top.privacy}</p>
        <DialogClose asChild><Button className="justify-self-end">{dict.top.close}</Button></DialogClose>
      </DialogContent>
    </Dialog>
  );
}

function ClearData() {
  const { dict } = useDictionary();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className={cn(ON_BAR, ICON_ON_PHONES)}>
          <Trash2 aria-hidden />
          <span className="max-md:sr-only">{dict.clear.button}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{dict.clear.title}</DialogTitle>
        <DialogDescription>{dict.clear.body}</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button variant="ghost">{dict.clear.cancel}</Button></DialogClose>
          <DialogClose asChild>
            <Button variant="destructive" onClick={clearEverything}>{dict.clear.confirm}</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TopBar() {
  const { dict, language } = useDictionary();
  return (
    <header className="border-b-4 border-geru bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-[90rem] items-center gap-1 px-4 py-2 md:gap-2">
        <div className="min-w-0 flex-1 lg:flex lg:items-baseline lg:gap-3">
          <h1 className="text-xl">{dict.app.name}</h1>
          <p className="hidden truncate text-sm lg:block">{dict.app.tagline}</p>
        </div>
        <Disclaimer />
        <ClearData />
        <Shortcuts />
        <div className="w-32 shrink-0">
          <NativeSelect
            aria-label={dict.language.label}
            value={language}
            onChange={(event) => changeLanguage(event.target.value as Language)}
          >
            {LANGUAGE_CODES.map((code) => (
              <option key={code} value={code} lang={code}>{LANGUAGES[code].native}</option>
            ))}
          </NativeSelect>
        </div>
      </div>
    </header>
  );
}
