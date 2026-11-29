import * as React from "react";
import { DayPicker } from "react-day-picker";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        root: "relative",
        months: "flex flex-col sm:flex-row gap-4",
        month: "flex flex-col gap-4 relative",
        month_caption: "flex items-center justify-between px-1 mb-2 h-8",
        caption_label: "text-sm font-semibold text-navy",
        nav: "flex items-center gap-1",
        button_previous:
          "absolute left-1 top-0 inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-white text-navy hover:bg-cream",
        button_next:
          "absolute right-1 top-0 inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-white text-navy hover:bg-cream",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-9 text-center text-xs font-medium text-muted",
        week: "flex w-full mt-2",
        day: "relative h-9 w-9 p-0 text-center",
        day_button:
          "relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-sm font-normal text-navy transition hover:bg-cream focus-visible:outline-2 focus-visible:outline-navy disabled:opacity-40",
        selected:
          "bg-navy text-white hover:bg-navy hover:text-white focus:bg-navy focus:text-white [&>button]:bg-navy [&>button]:text-white [&>button]:hover:bg-navy",
        range_start:
          "bg-navy text-white rounded-l-lg [&>button]:bg-navy [&>button]:text-white",
        range_end:
          "bg-navy text-white rounded-r-lg [&>button]:bg-navy [&>button]:text-white",
        range_middle:
          "bg-navy/15 text-navy [&>button]:bg-transparent",
        today: "border border-gold text-navy",
        outside: "text-muted/50 opacity-50",
        disabled: "text-muted/40 opacity-40",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: (props) => {
          const { orientation } = props;
          if (orientation === "left") return <ChevronLeft className="h-4 w-4" />;
          return <ChevronRight className="h-4 w-4" />;
        },
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
