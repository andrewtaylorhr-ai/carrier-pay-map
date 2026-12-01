// Recruiter pay statements as a Word file: one page per recruiter, with the
// same numbers as their row in the payroll sheet.
import { BASE_PATH } from "@/lib/basePath";
import { downloadDocx, type DocBlock, type DocCell, type DocImage } from "@/lib/docx";
import { MINUTES_PER_DAY, paidText, pay, type Statement } from "@/lib/statements";
import type { RecruiterTeam } from "@/lib/carriers/types";

export interface StatementDoc {
  s: Statement;
  no: string; // statement number
}

const GRAY = "555555";
const RED = "B42318";

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};
const neg = (v: number) => (v < 0 ? RED : undefined);

function statementBlocks({ s, no }: StatementDoc, ym: string, date: string, team: RecruiterTeam, logo: boolean): DocBlock[] {
  const blocks: DocBlock[] = [];
  blocks.push({
    kind: "table",
    widths: [2.2, 2.8, 2.0],
    rows: [
      [
        logo ? { image: { id: "logo", width: 1.1, height: 1.1 } } : { text: "Class A Recruiting", bold: true, size: 14 },
        { text: "Recruiter Pay Statement", bold: true, size: 16, align: "center" },
        { text: `Period ${fmtDate(`${ym}-01`)} – ${fmtDate(monthEnd(ym))}`, bold: true, size: 9, align: "right" },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 14 });
  blocks.push({
    kind: "table",
    widths: [2.0, 1.4, 3.6],
    rows: [
      [
        { text: `Statement ${no}`, bold: true, size: 12 },
        { text: fmtDate(date), size: 12, align: "center" },
        { text: s.row.name, bold: true, size: 12, align: "right" },
      ],
    ],
  });
  blocks.push({ kind: "spacer", size: 10 });

  const uz = team === "uzbek";
  const left: [string, string, string?][] = [
    ["Base pay", pay(s, s.base)],
    [`Unpaid days (${s.unpaid})`, pay(s, s.unpaidDed), neg(s.unpaidDed)],
    [`Late (${s.late} min)`, pay(s, s.lateDed), neg(s.lateDed)],
    ["Commission", pay(s, s.commission)],
    ["Charges", pay(s, s.charges), neg(s.charges)],
    [s.inLocal || !uz ? "Total" : "Total (USD)", pay(s, s.total)],
  ];
  const right: [string, string][] = [
    ["Work days", String(s.workDays)],
    ["Unpaid days", String(s.unpaid)],
    ["Minutes late", String(s.late)],
    ["Day rate", pay(s, s.dayRate)],
    uz && !s.inLocal ? ["Exchange rate", `${s.rate.toLocaleString("en-US")} UZS`] : ["", ""],
    ["Being Paid", paidText(s, team)],
  ];
  blocks.push({
    kind: "table",
    widths: [0.4, 1.9, 1.5, 0.4, 1.5, 1.3],
    rows: left.map((l, i) => {
      const tot = i === left.length - 1;
      return [
        {},
        { text: l[0], bold: true, size: 10, top: tot },
        { text: l[1], bold: tot, size: 10, align: "right", color: l[2], top: tot },
        {},
        { text: right[i][0], bold: true, size: 10, top: tot },
        { text: right[i][1], bold: tot, size: 10, align: "right", top: tot },
      ] as DocCell[];
    }),
  });

  blocks.push({ kind: "spacer", size: 24 });
  blocks.push({
    kind: "para",
    size: 8,
    color: GRAY,
    text:
      `Being Paid = base pay − unpaid days × day rate − minutes late × day rate ÷ ${MINUTES_PER_DAY} + commission − charges` +
      `${uz && !s.inLocal ? ", times the exchange rate" : ""}. Day rate = base pay ÷ work days. ` +
      `${uz ? "Paid in UZS." : "Paid in USD."} Questions about this statement? Contact payroll.`,
  });
  return blocks;
}

async function loadLogo(): Promise<DocImage | null> {
  try {
    const res = await fetch(`${BASE_PATH}/logos/class-a.png`);
    if (!res.ok) return null;
    return { id: "logo", data: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    return null;
  }
}

// One Word file with a page per statement.
export async function downloadStatementsDocx(filename: string, docs: StatementDoc[], ym: string, date: string, team: RecruiterTeam) {
  const logo = await loadLogo();
  const blocks = docs.flatMap((d, i) => [...(i ? [{ kind: "pageBreak" } as DocBlock] : []), ...statementBlocks(d, ym, date, team, !!logo)]);
  downloadDocx(filename, blocks, logo ? [logo] : []);
}
