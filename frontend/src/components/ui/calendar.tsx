import * as React from "react";
import { DayPicker } from "react-day-picker";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      // Render the prev/next buttons inside the month (next to the caption) so
      // they are positioned against the month box instead of the calendar root.
      // With the legacy layout the buttons sat behind the month element and
      // most of their area was not clickable.
      navLayout="around"
      // Always show 6 week rows (42 days) so the calendar keeps the same
      // height while navigating months, instead of growing/shrinking with
      // months that span 4, 5 or 6 weeks.
      fixedWeeks
      className={cn("p-4", className)}
      classNames={{
        root: "relative",
        months: "flex flex-col sm:flex-row gap-6",
        month: "flex flex-col gap-5 relative",
        month_caption: "flex items-center justify-between px-12 mb-3 h-10",
        caption_label: "text-base font-semibold text-navy",
        nav: "flex items-center gap-1",
        button_previous:
          "absolute left-0 top-0 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-white text-navy hover:bg-cream",
        button_next:
          "absolute right-0 top-0 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-white text-navy hover:bg-cream",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-12 text-center text-sm font-semibold text-muted",
        week: "flex w-full mt-1.5",
        day: "relative h-12 w-12 p-0 text-center",
        day_button:
          "relative z-10 inline-flex h-12 w-12 items-center justify-center rounded-xl border-0 bg-transparent p-0 text-base font-medium text-navy transition hover:bg-cream focus-visible:outline-2 focus-visible:outline-navy disabled:opacity-40",
        selected:
          "bg-navy text-white shadow-md hover:bg-navy hover:text-white focus:bg-navy focus:text-white [&>button]:bg-navy [&>button]:text-white [&>button]:hover:bg-navy [&>button]:font-semibold",
        today: "border-2 border-gold text-navy",
        outside: "text-muted/45 opacity-60",
        disabled: "text-muted/35 opacity-40",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: (props) => {
          const { orientation } = props;
          if (orientation === "left") return <ChevronLeft className="h-5 w-5" />;
          return <ChevronRight className="h-5 w-5" />;
        },
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
