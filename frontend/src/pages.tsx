import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion"
import {
  Bar,
  BarChart,
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { ArrowRight, CarFront, Check, ChevronDown, ChevronUp, CircleCheck, CircleHelp, Clock3, Copy, Download, FilePlus2, KeyRound, Plus, Search, ShieldCheck, Trash2, Users } from "lucide-react"
import { toast } from "sonner"
import { MapContainer, CircleMarker, TileLayer, Tooltip as MapTooltip } from "react-leaflet"
import { Link } from "react-router-dom"
import "leaflet/dist/leaflet.css"
import { apiRequest } from "@/lib/api"
import type { AuthUser, DashboardStats } from "@/lib/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type CaseStatus = "Unsolved" | "Solved" | "Cleared"

interface CaseRow {
  id: number
  reference_no: string
  complainant_name: string
  complainant_email?: string
  vehicle_details?: string
  status: CaseStatus
  barangay_number?: number
  incident_date?: string
  created_at?: string
  officer_name?: string
  blotter_entry_no?: string
  vehicle_type?: string
  ioc?: string
}

interface CaseDetail extends CaseRow {
  complainant_contact?: string
  complainant_address?: string
  incident_location?: string
  place_of_occurrence?: string
  incident_time?: string
  narrative?: string
  suspect_details_summary?: string
  suspects?: Array<{
    id: number
    full_name?: string
    alias?: string
    address?: string
    other_details?: string
  }>
}

interface UserRow {
  id: number
  full_name: string
  username: string
  role: "admin" | "officer"
  email?: string | null
  is_active: boolean
  created_at?: string
}

interface ActivityRow {
  id: number
  created_at: string
  username: string
  action: string
  description: string
}

interface BackupRow {
  name: string
  size_mb: number
  created_at: string
}

interface Station {
  id: number
  station_name: string
  station_number: number
  location: string
}

interface Hotspot {
  barangay_number: number
  barangay_name?: string
  district_id?: number
  district_name?: string
  incident_count: number
  last_incident?: string
  resolution_rate?: string
  status: string
}

const panelClass = "rounded-2xl border-0 shadow-[0_8px_24px_-18px_rgba(15,35,70,0.28)] ring-1 ring-slate-200/80 transition-all duration-200 hover:shadow-[0_16px_34px_-22px_rgba(15,35,70,0.4)] dark:ring-slate-800"
const statuses: CaseStatus[] = ["Unsolved", "Solved", "Cleared"]
const noCaseRows: CaseRow[] = []
const statusColor: Record<CaseStatus, string> = {
  Unsolved: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  Solved: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  Cleared: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
}

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="relative isolate flex min-h-36 flex-col justify-between gap-5 overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/90 p-5 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30 sm:flex-row sm:items-center sm:p-7"
      initial={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.25 }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 -z-10 size-64 rounded-full border-[28px] border-blue-100/60 dark:border-blue-900/20" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-36 -z-10 size-48 rounded-full border border-blue-200/60 dark:border-blue-800/30" />
      <div className="relative max-w-2xl">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#1e4d8c] ring-1 ring-blue-100 dark:bg-blue-950/60 dark:text-blue-200 dark:ring-blue-900">
          <span className="size-1.5 rounded-full bg-[#d6ad53]" />
          {eyebrow}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">{title}</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-300">{description}</p>
      </div>
      {action && <div className="relative shrink-0">{action}</div>}
    </motion.div>
  )
}

function QueryNotice({
  pending,
  error,
  empty,
  noun,
}: {
  pending: boolean
  error?: Error | null
  empty?: boolean
  noun: string
}) {
  if (pending) {
    return (
      <div className="space-y-3 p-5">
        <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
        <div className="h-4 w-full animate-pulse rounded bg-muted" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="p-5 text-sm text-rose-700 dark:text-rose-300">
        Could not load {noun}: {error.message}
      </div>
    )
  }
  if (empty) {
    return (
      <div className="grid justify-items-center gap-2 p-10 text-center text-sm text-muted-foreground">
        <CircleHelp className="size-6" />
        <p>No {noun} to display yet.</p>
      </div>
    )
  }
  return null
}

function StatusBadge({ status }: { status: CaseStatus }) {
  return <Badge className={statusColor[status]}>{status}</Badge>
}

function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (page: number) => void
}) {
  return (
    <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
      <span>Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <Button disabled={page <= 1} onClick={() => onChange(page - 1)} size="sm" variant="outline">
          Previous
        </Button>
        <Button disabled={page >= totalPages} onClick={() => onChange(page + 1)} size="sm" variant="outline">
          Next
        </Button>
      </div>
    </div>
  )
}

function CountUp({ value }: { value: number }) {
  const source = useMotionValue(0)
  const spring = useSpring(source, { damping: 24, stiffness: 70, mass: 0.8 })
  const display = useTransform(spring, (count) => Math.round(count).toLocaleString())

  useEffect(() => {
    source.set(value)
  }, [source, value])

  return <motion.span>{display}</motion.span>
}

function SortButton({
  label,
  active,
  descending,
  onClick,
}: {
  label: string
  active: boolean
  descending: boolean
  onClick: () => void
}) {
  return (
    <Button className="h-auto p-0 font-medium" onClick={onClick} variant="ghost">
      {label}
      {active ? descending ? <ChevronDown className="ml-1 size-3.5" /> : <ChevronUp className="ml-1 size-3.5" /> : null}
    </Button>
  )
}

function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pending,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  pending: boolean
  onConfirm: () => void
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button disabled={pending} onClick={() => onOpenChange(false)} variant="outline">Cancel</Button>
          <Button disabled={pending} onClick={onConfirm} variant="destructive">{pending ? "Please wait…" : confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TemporaryPasswordDialog({
  username,
  password,
  onOpenChange,
}: {
  username: string
  password: string
  onOpenChange: (open: boolean) => void
}) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password)
      setCopied(true)
      setCopyError("")
      toast.success("Temporary password copied.")
    } catch {
      setCopyError("Copy was blocked by the browser. Select the password above and copy it manually.")
    }
  }

  function downloadCredentials() {
    const contents = `Username: ${username}\nTemporary password: ${password}\n\nKeep this file secure and delete it after the password has been changed.`
    const file = new Blob([contents], { type: "text/plain;charset=utf-8" })
    const url = URL.createObjectURL(file)
    const link = document.createElement("a")
    const safeUsername = username.replace(/[^a-zA-Z0-9_-]/g, "_")
    link.href = url
    link.download = `temporary-credentials-${safeUsername || "account"}.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className="gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-md">
        <div className="bg-gradient-to-br from-[#102a56] via-[#173b71] to-[#1e4d8c] px-6 py-6 text-white">
          <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-white/10 text-[#e2bd65] ring-1 ring-white/15">
            <KeyRound className="size-5" />
          </div>
          <DialogHeader>
            <DialogTitle className="text-xl text-white">Temporary password</DialogTitle>
            <DialogDescription className="text-blue-100">
              Account: <span className="font-semibold text-white">{username}</span>
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className="space-y-4 p-6">
          <label className="grid gap-2 text-sm font-medium">
            Copy or save this password
            <input
              aria-label="Temporary password"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 font-mono text-base tracking-wide text-slate-900 outline-none selection:bg-blue-200 focus-visible:ring-2 focus-visible:ring-[#1e4d8c] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              onFocus={(event) => event.currentTarget.select()}
              readOnly
              value={password}
            />
          </label>
          {copyError && <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{copyError}</p>}
          <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900 ring-1 ring-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900/60">
            This password is shown only once. Share it securely and have the user change it after signing in. Keep any downloaded copy protected.
          </p>
        </div>
        <DialogFooter className="flex-col-reverse border-t bg-slate-50 p-4 dark:bg-slate-900 sm:flex-row">
          <Button onClick={downloadCredentials} variant="outline"><Download className="mr-2 size-4" />Download</Button>
          <Button onClick={() => void copyPassword()}><Copy className="mr-2 size-4" />{copied ? <><Check className="mr-1 size-4" />Copied</> : "Copy password"}</Button>
          <Button className="sm:ml-1" onClick={() => onOpenChange(false)} variant="ghost">Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DashboardPage({ user }: { user: AuthUser }) {
  const [chartStyle, setChartStyle] = useState<"bar" | "line">("bar")
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<DashboardStats>("/api/dashboard"),
  })
  const stats = query.data
  const counts = stats?.case_status_data
  const cardValues: Array<[string, number]> =
    user.role === "admin"
      ? [
          ["Total Cases", stats?.total_cases ?? 0],
          ["Unsolved", stats?.unsolved_cases ?? 0],
          ["Solved", stats?.solved_cases ?? 0],
          ["Cleared", stats?.cleared_cases ?? 0],
        ]
      : [
          ["My Cases", stats?.my_cases ?? 0],
          ["Unsolved", stats?.my_unsolved ?? 0],
          ["Solved", stats?.my_solved ?? 0],
          ["Cleared", stats?.my_cleared ?? 0],
        ]
  const cards = cardValues.map(([label, value]) => ({
    label,
    value,
    icon: label === "Cleared" ? CircleCheck : label === "Unsolved" ? Clock3 : CircleHelp,
    accent: label === "Cleared"
      ? "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300"
      : label === "Unsolved"
        ? "text-amber-700 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300"
        : "text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300",
  }))
  const distribution = [
    { status: "Unsolved", cases: counts?.unsolved ?? 0 },
    { status: "Solved", cases: counts?.solved ?? 0 },
    { status: "Cleared", cases: counts?.cleared ?? 0 },
  ]

  return (
    <div className="space-y-7">
      <motion.section
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#102a56] via-[#173b71] to-[#1e4d8c] p-6 text-white shadow-lg shadow-blue-950/10 sm:p-8"
        initial={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.35 }}
      >
        <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full border-[32px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-28 right-40 size-64 rounded-full border-[1px] border-white/10" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-4 flex items-center gap-2">
              <Badge className="border border-white/20 bg-white/10 text-blue-50 hover:bg-white/10">
                {user.role === "admin" ? "UNIT ADMINISTRATION" : "OFFICER WORKSPACE"}
              </Badge>
              <span className="flex items-center gap-1.5 text-xs text-blue-100">
                <span className={`size-2 rounded-full ${query.isError ? "bg-rose-400" : "bg-emerald-300"}`} />
                {query.isError ? "Data unavailable" : query.isFetching ? "Updating" : "System overview"}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {user.role === "admin" ? "Good day" : "Welcome"}, {user.full_name.split(" ")[0]}.
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
              {user.role === "admin"
                ? "Monitor case activity, review officer workload, and keep unit operations moving."
                : "Your case workspace is ready. Review your assignments or record a new incident."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="bg-white text-[#102a56] shadow-sm hover:bg-blue-50">
              <Link to="/cases/new"><FilePlus2 className="mr-2 size-4" />New case</Link>
            </Button>
            <Button asChild className="border-white/25 bg-white/10 text-white hover:bg-white/20" variant="outline">
              <Link to={user.role === "admin" ? "/manage-users" : "/queue"}>
                {user.role === "admin" ? <Users className="mr-2 size-4" /> : <ArrowRight className="mr-2 size-4" />}
                {user.role === "admin" ? "Manage users" : "Open my queue"}
              </Link>
            </Button>
          </div>
        </div>
      </motion.section>
      {query.isError && <p className="text-sm text-rose-700">{query.error.message}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, accent }, index) => (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            initial={{ opacity: 0, y: 12 }}
            key={label}
            transition={{ delay: index * 0.06, duration: 0.3 }}
            whileHover={{ y: -4 }}
          >
            <Card className={`${panelClass} h-full transition-shadow hover:shadow-md`}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">
                  {query.isPending ? <span className="inline-block h-9 w-14 animate-pulse rounded bg-muted" /> : <CountUp value={value} />}
                  </p>
                  {label === "Cleared" && user.role === "admin" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {stats?.resolution_rate ?? 0}% resolution rate
                    </p>
                  )}
                </div>
                <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${accent}`}>
                  <Icon className="size-5" />
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>
      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold tracking-tight">Quick access</h2>
            <p className="mt-1 text-sm text-muted-foreground">Jump straight to a common task.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(user.role === "admin"
            ? [
                { title: "Process a case", description: "Register a new incident", to: "/cases/new", icon: FilePlus2, tone: "text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300" },
                { title: "Review case records", description: "Search and inspect cases", to: "/admin/cases", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300" },
                { title: "Manage users", description: "Accounts and permissions", to: "/manage-users", icon: Users, tone: "text-violet-700 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-300" },
                { title: "View reports", description: "Explore case trends", to: "/reports", icon: Clock3, tone: "text-amber-700 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300" },
              ]
            : [
                { title: "Process a case", description: "Register an incident", to: "/cases/new", icon: FilePlus2, tone: "text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300" },
                { title: "Open my queue", description: "Update assigned cases", to: "/queue", icon: Clock3, tone: "text-amber-700 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300" },
                { title: "Case records", description: "Find a case record", to: "/admin/cases", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300" },
                { title: "View reports", description: "Review case activity", to: "/reports", icon: Users, tone: "text-violet-700 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-300" },
              ]).map(({ title, description, to, icon: Icon, tone }, index) => (
                <motion.div key={title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                  <Link className="group flex h-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800" to={to}>
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="size-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{title}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-[#1e4d8c]" />
                  </Link>
                </motion.div>
              ))}
        </div>
      </section>
      {query.isPending ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {[0, 1].map((item) => <Card className={`${panelClass} h-80 animate-pulse bg-muted/40`} key={item} />)}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className={panelClass}>
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">Case status distribution</CardTitle>
                <CardDescription>Breakdown by current investigation status</CardDescription>
              </div>
              <div aria-label="Chart style" className="flex rounded-lg bg-muted p-1" role="group">
                <Button aria-pressed={chartStyle === "bar"} className="h-7 px-2 text-xs" onClick={() => setChartStyle("bar")} variant={chartStyle === "bar" ? "secondary" : "ghost"}>Bars</Button>
                <Button aria-pressed={chartStyle === "line"} className="h-7 px-2 text-xs" onClick={() => setChartStyle("line")} variant={chartStyle === "line" ? "secondary" : "ghost"}>Line</Button>
              </div>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                {chartStyle === "bar" ? (
                  <BarChart data={distribution} margin={{ left: -20, right: 12, top: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis axisLine={false} dataKey="status" tickLine={false} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "rgba(30,77,140,.08)" }} />
                    <Bar dataKey="cases" fill="#1e4d8c" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <LineChart data={distribution} margin={{ left: -20, right: 12, top: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis axisLine={false} dataKey="status" tickLine={false} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Line activeDot={{ r: 7 }} dataKey="cases" dot={{ r: 4 }} stroke="#1e4d8c" strokeWidth={3} type="monotone" />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card className={panelClass}>
            <CardHeader>
              <CardTitle className="text-base">
                {user.role === "admin" ? "Officer workload" : "My recent cases"}
              </CardTitle>
              <CardDescription>
                {user.role === "admin" ? "Active officers ranked by assigned case count" : "Recently assigned to your account"}
              </CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              {user.role === "admin" && stats?.officer_workload?.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.officer_workload} layout="vertical" margin={{ left: 16, right: 18 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis allowDecimals={false} type="number" />
                    <YAxis dataKey="name" type="category" width={100} />
                    <Tooltip />
                    <Bar dataKey="cases" fill="#d6ad53" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : user.role === "admin" ? (
                <div className="grid h-full place-items-center text-sm text-muted-foreground">No active officer workload.</div>
              ) : (
                <div className="h-full space-y-3 overflow-y-auto">
                  {(stats?.my_recent_cases ?? []).map((item) => (
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 p-3" key={item.reference_no}>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.reference_no}</p>
                        <p className="truncate text-xs text-muted-foreground">{item.complainant_name}</p>
                      </div>
                      <StatusBadge status={item.status as CaseStatus} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {user.role === "admin" && (
        <Card className={panelClass}>
          <CardHeader>
            <CardTitle className="text-base">Recent cases</CardTitle>
            <CardDescription>Latest records received by the unit</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {(stats?.recent_cases ?? []).map((item) => (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-0" key={item.reference_no}>
                <div>
                  <p className="text-sm font-medium">{item.reference_no}</p>
                  <p className="text-xs text-muted-foreground">{item.complainant_name}</p>
                </div>
                <StatusBadge status={item.status as CaseStatus} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function UserDialog({
  user,
  open,
  onOpenChange,
  onSubmit,
  pending,
}: {
  user: UserRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: { full_name: string; email: string; role: "admin" | "officer"; is_active: boolean; username?: string }) => void
  pending: boolean
}) {
  const [fullName, setFullName] = useState(user?.full_name ?? "")
  const [email, setEmail] = useState(user?.email ?? "")
  const [role, setRole] = useState<"admin" | "officer">(user?.role ?? "officer")
  const [username, setUsername] = useState("")

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit({ full_name: fullName, email, role, is_active: user?.is_active ?? true, username })
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? "Edit user" : "Add a user"}</DialogTitle>
          <DialogDescription>
            {user ? `Update ${user.username}'s account details.` : "A temporary secure password will be generated."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {!user && (
            <label className="block space-y-1.5 text-sm font-medium">
              Username
              <Input minLength={3} maxLength={20} onChange={(event) => setUsername(event.target.value)} pattern="[A-Za-z0-9_]+" required value={username} />
            </label>
          )}
          <label className="block space-y-1.5 text-sm font-medium">
            Full name
            <Input onChange={(event) => setFullName(event.target.value)} required value={fullName} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            Email
            <Input onChange={(event) => setEmail(event.target.value)} type="email" value={email ?? ""} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            Role
            <select className="h-9 w-full rounded-lg border bg-background px-3 text-sm" onChange={(event) => setRole(event.target.value as "admin" | "officer")} value={role}>
              <option value="officer">Officer</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <DialogFooter>
            <Button disabled={pending} type="submit">{pending ? "Saving..." : user ? "Save changes" : "Create user"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ManageUsersPage({ currentUser }: { currentUser: AuthUser }) {
  const qc = useQueryClient()
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "officer">("all")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selected, setSelected] = useState<UserRow | null>(null)
  const [sortField, setSortField] = useState<"full_name" | "username" | "email" | "role" | "is_active">("full_name")
  const [descending, setDescending] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{
    user: UserRow
    method: string
    suffix?: string
    kind: "reset" | "delete"
  } | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState<{ username: string; password: string } | null>(null)
  const query = useQuery({ queryKey: ["users"], queryFn: () => apiRequest<{ users: UserRow[] }>("/api/users") })
  const save = useMutation({
    mutationFn: (data: { full_name: string; email: string; role: "admin" | "officer"; is_active: boolean; username?: string }) =>
      apiRequest<{ message: string; generated_password?: string }>(
        selected ? `/api/users/${selected.id}` : "/api/users",
        { method: selected ? "PUT" : "POST", body: JSON.stringify(data) },
      ),
    onSuccess: async (result, variables) => {
      if (result.generated_password) {
        setTemporaryPassword({ username: variables.username ?? selected?.username ?? "new account", password: result.generated_password })
      } else {
        toast.success(result.message)
      }
      setDialogOpen(false)
      setSelected(null)
      await qc.invalidateQueries({ queryKey: ["users"] })
    },
    onError: (error) => toast.error(error.message),
  })
  const action = useMutation({
    mutationFn: ({ id, method, suffix }: { id: number; method: string; suffix?: string; username: string }) =>
      apiRequest<{ message: string; generated_password?: string }>(
        `/api/users/${id}${suffix ?? ""}`,
        { method },
      ),
    onSuccess: async (result, variables) => {
      if (result.generated_password) {
        setTemporaryPassword({ username: variables.username, password: result.generated_password })
      } else {
        toast.success(result.message)
      }
      await qc.invalidateQueries({ queryKey: ["users"] })
    },
    onError: (error) => toast.error(error.message),
  })
  const allUsers = query.data?.users ?? []
  const users = allUsers.filter((item) =>
    (roleFilter === "all" || item.role === roleFilter) &&
    `${item.full_name} ${item.username} ${item.email ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  )
  const sortedUsers = [...users].sort((a, b) => {
    const left = a[sortField] ?? ""
    const right = b[sortField] ?? ""
    const compare = typeof left === "boolean" && typeof right === "boolean"
      ? Number(left) - Number(right)
      : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" })
    return descending ? -compare : compare
  })

  function sortBy(field: typeof sortField) {
    if (sortField === field) setDescending((value) => !value)
    else {
      setSortField(field)
      setDescending(false)
    }
  }

  function openEdit(user: UserRow) {
    setSelected(user)
    setDialogOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeading
        action={<Button onClick={() => { setSelected(null); setDialogOpen(true) }}><Plus className="mr-2 size-4" />Add user</Button>}
        description="Create, update, and manage officer and administrator accounts."
        eyebrow="Administration"
        title="Manage users"
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Total accounts", value: allUsers.length, note: "Registered system users", tone: "text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300", icon: Users },
          { label: "Administrators", value: allUsers.filter((item) => item.role === "admin").length, note: "Administrative access", tone: "text-violet-700 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-300", icon: ShieldCheck },
          { label: "Active officers", value: allUsers.filter((item) => item.role === "officer" && item.is_active).length, note: "Enabled officer accounts", tone: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300", icon: CircleCheck },
        ].map(({ label, value, note, tone, icon: Icon }, index) => (
          <motion.div key={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -3 }}>
            <Card className={panelClass}><CardContent className="flex items-center justify-between gap-3 p-4">
              <div><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{query.isPending ? "—" : value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>
              <span className={`flex size-11 items-center justify-center rounded-xl ${tone}`}><Icon className="size-5" /></span>
            </CardContent></Card>
          </motion.div>
        ))}
      </div>
      <Card className={panelClass}>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle className="text-base">System accounts</CardTitle><CardDescription>Showing {users.length} of {allUsers.length} accounts</CardDescription></div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <div className="flex rounded-lg bg-muted p-1">
              {(["all", "admin", "officer"] as const).map((role) => (
                <Button aria-pressed={roleFilter === role} className="h-7 px-2.5 text-xs capitalize" key={role} onClick={() => setRoleFilter(role)} variant={roleFilter === role ? "secondary" : "ghost"}>{role === "all" ? "All roles" : role}</Button>
              ))}
            </div>
            <div className="relative w-full sm:w-64"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" onChange={(event) => setSearch(event.target.value)} placeholder="Search users" value={search} /></div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {(query.isPending || query.isError || users.length === 0) ? (
            <QueryNotice empty={!query.isPending && !query.isError && users.length === 0} error={query.error} noun="users" pending={query.isPending} />
          ) : (
            <Table className="min-w-[1100px]">
              <TableHeader><TableRow>
                <TableHead><SortButton active={sortField === "full_name"} descending={descending} label="Name" onClick={() => sortBy("full_name")} /></TableHead>
                <TableHead><SortButton active={sortField === "username"} descending={descending} label="Username" onClick={() => sortBy("username")} /></TableHead>
                <TableHead><SortButton active={sortField === "email"} descending={descending} label="Email" onClick={() => sortBy("email")} /></TableHead>
                <TableHead><SortButton active={sortField === "role"} descending={descending} label="Role" onClick={() => sortBy("role")} /></TableHead>
                <TableHead><SortButton active={sortField === "is_active"} descending={descending} label="Status" onClick={() => sortBy("is_active")} /></TableHead>
                <TableHead className="sticky right-0 z-20 min-w-[265px] bg-background text-right shadow-[-8px_0_12px_-10px_rgba(15,23,42,0.5)]">Actions</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {sortedUsers.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.full_name}</TableCell><TableCell>{item.username}</TableCell><TableCell>{item.email || "—"}</TableCell><TableCell className="capitalize">{item.role}</TableCell>
                    <TableCell><Badge variant={item.is_active ? "default" : "secondary"}>{item.is_active ? "Active" : "Inactive"}</Badge></TableCell>
                    <TableCell className="sticky right-0 z-10 bg-background shadow-[-8px_0_12px_-10px_rgba(15,23,42,0.5)]"><div className="flex flex-nowrap justify-end gap-1">
                      <Button onClick={() => openEdit(item)} size="sm" variant="outline">Edit</Button>
                      <Button disabled={item.id === currentUser.id || action.isPending} onClick={() => action.mutate({ id: item.id, method: "POST", suffix: "/toggle-status", username: item.username })} size="sm" variant="outline">{item.is_active ? "Disable" : "Enable"}</Button>
                      <Button disabled={action.isPending} onClick={() => setConfirmAction({ user: item, method: "POST", suffix: "/reset-password", kind: "reset" })} size="sm" variant="outline">Reset password</Button>
                      <Button disabled={item.id === currentUser.id || action.isPending} onClick={() => setConfirmAction({ user: item, method: "DELETE", kind: "delete" })} size="icon" variant="ghost"><Trash2 className="size-4 text-rose-600" /></Button>
                    </div></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <UserDialog key={`${selected?.id ?? "new"}-${dialogOpen}`} onOpenChange={setDialogOpen} onSubmit={(data) => save.mutate(data)} open={dialogOpen} pending={save.isPending} user={selected} />
      {temporaryPassword && <TemporaryPasswordDialog onOpenChange={(open) => { if (!open) setTemporaryPassword(null) }} password={temporaryPassword.password} username={temporaryPassword.username} />}
      {confirmAction && (
        <ConfirmActionDialog
          confirmLabel={confirmAction.kind === "delete" ? "Delete user" : "Reset password"}
          description={confirmAction.kind === "delete"
            ? `Permanently delete ${confirmAction.user.username}? This action cannot be undone.`
            : `Generate a new temporary password for ${confirmAction.user.username}?`}
          onConfirm={() => {
            action.mutate({ id: confirmAction.user.id, method: confirmAction.method, suffix: confirmAction.suffix, username: confirmAction.user.username })
            setConfirmAction(null)
          }}
          onOpenChange={(open) => { if (!open) setConfirmAction(null) }}
          open
          pending={action.isPending}
          title={confirmAction.kind === "delete" ? "Delete this user?" : "Reset this password?"}
        />
      )}
    </div>
  )
}

interface CaseForm {
  complainant_name: string
  complainant_email: string
  complainant_contact: string
  complainant_address: string
  incident_date: string
  incident_time: string
  incident_location: string
  place_of_occurrence: string
  barangay_number: string
  station_concern_id: string
  blotter_entry_no: string
  vehicle_type: string
  vehicle_make: string
  vehicle_model: string
  vehicle_color: string
  vehicle_year: string
  plate_number: string
  chassis_number: string
  engine_number: string
  engine_cc: string
  narrative: string
}

interface SuspectForm {
  full_name: string
  alias: string
  other_details: string
}

const initialCaseForm: CaseForm = {
  complainant_name: "",
  complainant_email: "",
  complainant_contact: "",
  complainant_address: "",
  incident_date: new Date().toISOString().slice(0, 10),
  incident_time: "",
  incident_location: "",
  place_of_occurrence: "",
  barangay_number: "",
  station_concern_id: "",
  blotter_entry_no: "",
  vehicle_type: "",
  vehicle_make: "",
  vehicle_model: "",
  vehicle_color: "",
  vehicle_year: "",
  plate_number: "",
  chassis_number: "",
  engine_number: "",
  engine_cc: "",
  narrative: "",
}

export function ProcessCasePage() {
  const qc = useQueryClient()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(initialCaseForm)
  const [suspects, setSuspects] = useState<SuspectForm[]>([])
  const stations = useQuery({ queryKey: ["stations"], queryFn: () => apiRequest<{ stations: Station[] }>("/api/police-stations") })
  const create = useMutation({
    mutationFn: () => apiRequest<{ reference_no: string; message: string }>("/api/cases", {
      method: "POST",
      body: JSON.stringify({
        ...form,
        barangay_number: form.barangay_number || null,
        station_concern_id: form.station_concern_id || null,
        suspects: suspects.filter((suspect) =>
          Object.values(suspect).some((value) => value.trim()),
        ),
      }),
    }),
    onSuccess: async (result) => {
      toast.success(`Case recorded: ${result.reference_no}`)
      setForm(initialCaseForm)
      setSuspects([])
      setStep(0)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["cases"] }),
        qc.invalidateQueries({ queryKey: ["queue"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ])
    },
    onError: (error) => toast.error(error.message),
  })
  const steps = ["Complainant & incident", "Vehicle details", "Suspects", "Narrative & review"]

  function update<K extends keyof CaseForm>(key: K, value: CaseForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step < steps.length - 1) setStep((value) => value + 1)
    else create.mutate()
  }

  function field(key: keyof CaseForm, label: string, type = "text", required = false) {
    return (
      <label className="block space-y-1.5 text-sm font-medium" key={key}>
        {label}{required && <span className="text-rose-600"> *</span>}
        <Input onChange={(event) => update(key, event.target.value)} required={required} type={type} value={form[key]} />
      </label>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeading description="Record an incident in four guided steps. Required fields are marked." eyebrow="Case intake" title="Process a new case" />
      <Card className={panelClass}>
        <CardContent className="p-5 sm:p-7">
          <div className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {steps.map((label, index) => (
              <button aria-current={index === step ? "step" : undefined} className="group rounded-xl p-2 text-left transition-colors hover:bg-blue-50/80 disabled:cursor-default disabled:hover:bg-transparent dark:hover:bg-blue-950/30" key={label} onClick={() => { if (index < step) setStep(index) }} type="button" disabled={index >= step}>
                <div className={`mb-2 h-1.5 rounded-full transition-colors duration-300 ${index <= step ? "bg-gradient-to-r from-[#102a56] to-[#3978c6]" : "bg-slate-200 dark:bg-slate-700"}`} />
                <p className={`flex items-center gap-1.5 text-[11px] leading-4 sm:text-xs ${index === step ? "font-semibold text-[#1e4d8c] dark:text-blue-300" : "text-muted-foreground"}`}><span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] ${index < step ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : index === step ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" : "bg-slate-100 dark:bg-slate-800"}`}>{index < step ? <CircleCheck className="size-3" /> : index + 1}</span><span className="line-clamp-2">{label}</span></p>
              </button>
            ))}
          </div>
          <form className="space-y-6" onSubmit={next}>
            <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.18 }}>
            {step === 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {field("complainant_name", "Complainant name", "text", true)}
                {field("complainant_email", "Email address", "email")}
                {field("complainant_contact", "Contact number")}
                {field("complainant_address", "Address")}
                {field("incident_date", "Incident date", "date", true)}
                {field("incident_time", "Incident time", "time")}
                {field("incident_location", "Incident location", "text", true)}
                {field("place_of_occurrence", "Place of occurrence")}
                <label className="block space-y-1.5 text-sm font-medium">Barangay number
                  <Input min="1" onChange={(event) => update("barangay_number", event.target.value)} type="number" value={form.barangay_number} />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">Police station
                  <select className="h-9 w-full rounded-lg border bg-background px-3 text-sm" onChange={(event) => update("station_concern_id", event.target.value)} value={form.station_concern_id}>
                    <option value="">Select a station</option>
                    {(stations.data?.stations ?? []).map((station) => <option key={station.id} value={station.id}>{station.station_name}</option>)}
                  </select>
                </label>
                {field("blotter_entry_no", "Blotter entry number")}
              </div>
            )}
            {step === 1 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {field("vehicle_type", "Vehicle type", "text", true)}
                {field("vehicle_make", "Make")}
                {field("vehicle_model", "Model")}
                {field("vehicle_color", "Color")}
                {field("vehicle_year", "Year", "number")}
                {field("plate_number", "Plate number")}
                {field("chassis_number", "Chassis number")}
                {field("engine_number", "Engine number")}
                {field("engine_cc", "Engine displacement (cc)", "number")}
              </div>
            )}
            {step === 2 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">Suspect details</h2>
                    <p className="text-sm text-muted-foreground">Optional. Add any known persons connected to the incident.</p>
                  </div>
                  <Button onClick={() => setSuspects((items) => [...items, { full_name: "", alias: "", other_details: "" }])} type="button" variant="outline">
                    <Plus className="mr-2 size-4" />Add suspect
                  </Button>
                </div>
                {suspects.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No suspect details added.</p>
                ) : suspects.map((suspect, index) => (
                  <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2" key={index}>
                    <label className="space-y-1.5 text-sm font-medium">Name
                      <Input onChange={(event) => setSuspects((items) => items.map((item, row) => row === index ? { ...item, full_name: event.target.value } : item))} value={suspect.full_name} />
                    </label>
                    <label className="space-y-1.5 text-sm font-medium">Alias
                      <Input onChange={(event) => setSuspects((items) => items.map((item, row) => row === index ? { ...item, alias: event.target.value } : item))} value={suspect.alias} />
                    </label>
                    <label className="space-y-1.5 text-sm font-medium sm:col-span-2">Other details
                      <textarea className="min-h-20 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" maxLength={2000} onChange={(event) => setSuspects((items) => items.map((item, row) => row === index ? { ...item, other_details: event.target.value } : item))} value={suspect.other_details} />
                    </label>
                    <div className="sm:col-span-2">
                      <Button onClick={() => setSuspects((items) => items.filter((_, row) => row !== index))} type="button" variant="outline">Remove suspect</Button>
                    </div>
                  </div>
                ))}
              </section>
            )}
            {step === 3 && (
              <div className="space-y-4">
                <label className="block space-y-1.5 text-sm font-medium">Incident narrative <span className="text-rose-600">*</span>
                  <textarea className="min-h-40 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" maxLength={5000} onChange={(event) => update("narrative", event.target.value)} required value={form.narrative} />
                </label>
                <div className="grid gap-2 rounded-lg bg-muted/40 p-4 text-sm sm:grid-cols-2">
                  <p><span className="text-muted-foreground">Complainant:</span> {form.complainant_name || "—"}</p>
                  <p><span className="text-muted-foreground">Incident:</span> {form.incident_date || "—"} · {form.incident_location || "—"}</p>
                  <p><span className="text-muted-foreground">Vehicle:</span> {[form.vehicle_color, form.vehicle_year, form.vehicle_make, form.vehicle_model].filter(Boolean).join(" ") || "—"}</p>
                  <p><span className="text-muted-foreground">Plate:</span> {form.plate_number || "—"}</p>
                </div>
              </div>
            )}
            </motion.div>
            </AnimatePresence>
            <div className="flex justify-between border-t pt-4">
              <Button disabled={step === 0 || create.isPending} onClick={() => setStep((value) => value - 1)} type="button" variant="outline">Back</Button>
              <Button disabled={create.isPending} type="submit">{step === steps.length - 1 ? create.isPending ? "Submitting..." : "Submit case" : "Continue"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function QueuePage() {
  const qc = useQueryClient()
  const [filter, setFilter] = useState<"All" | CaseStatus>("All")
  const query = useQuery({ queryKey: ["queue"], queryFn: () => apiRequest<{ queue: CaseRow[]; counts: Record<string, number> }>("/api/queue") })
  const update = useMutation({
    mutationFn: ({ reference, status }: { reference: string; status: CaseStatus }) =>
      apiRequest(`/api/cases/${encodeURIComponent(reference)}`, { method: "PUT", body: JSON.stringify({ status }) }),
    onSuccess: async () => {
      toast.success("Case status updated.")
      await Promise.all([qc.invalidateQueries({ queryKey: ["queue"] }), qc.invalidateQueries({ queryKey: ["dashboard"] })])
    },
    onError: (error) => toast.error(error.message),
  })
  const entries = (query.data?.queue ?? []).filter((item) => filter === "All" || item.status === filter)

  return (
    <div className="space-y-6">
      <PageHeading description="Review queued cases and update investigation status." eyebrow="Case operations" title="Case queue" />
      <div className="grid gap-3 sm:grid-cols-3">
        {statuses.map((status, index) => {
          const value = query.data?.counts[status.toLowerCase()] ?? 0
          const tone = status === "Unsolved" ? "from-amber-50 to-white ring-amber-100 dark:from-amber-950/40 dark:to-slate-900 dark:ring-amber-900/50" : status === "Solved" ? "from-blue-50 to-white ring-blue-100 dark:from-blue-950/40 dark:to-slate-900 dark:ring-blue-900/50" : "from-emerald-50 to-white ring-emerald-100 dark:from-emerald-950/40 dark:to-slate-900 dark:ring-emerald-900/50"
          return <motion.div key={status} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -3 }}><Card className={`overflow-hidden rounded-2xl border-0 bg-gradient-to-br ${tone} shadow-sm ring-1`}><CardContent className="relative flex items-center justify-between p-5"><div><p className="text-sm font-medium text-muted-foreground">{status}</p><p className="mt-1 text-3xl font-bold tabular-nums">{query.isPending ? "—" : value}</p><p className="mt-1 text-xs text-muted-foreground">cases currently {status.toLowerCase()}</p></div><span className="text-4xl font-black text-slate-900/5 dark:text-white/5">0{index + 1}</span></CardContent></Card></motion.div>
        })}
      </div>
      <Card className={panelClass}>
        <CardHeader className="flex flex-col gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle className="text-base">Investigation board</CardTitle><CardDescription>{entries.length} case{entries.length === 1 ? "" : "s"} in this view</CardDescription></div>
          <div className="flex flex-wrap gap-2">
          {(["All", ...statuses] as const).map((value) => (
            <Button aria-pressed={filter === value} className="rounded-full" key={value} onClick={() => setFilter(value)} size="sm" variant={filter === value ? "default" : "outline"}>{value}<Badge className="ml-1" variant={filter === value ? "secondary" : "outline"}>{value === "All" ? query.data?.queue.length ?? 0 : query.data?.counts[value.toLowerCase()] ?? 0}</Badge></Button>
          ))}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {(query.isPending || query.isError || entries.length === 0) ? <QueryNotice empty={!query.isPending && !query.isError && entries.length === 0} error={query.error} noun="queued cases" pending={query.isPending} /> : (
            <div className="divide-y">
              {entries.map((item, index) => (
                <motion.div animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3 p-4 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-slate-800/40" initial={{ opacity: 0, y: 8 }} key={item.reference_no} transition={{ delay: index * 0.025 }}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{item.reference_no}</p><StatusBadge status={item.status} /></div>
                    <p className="mt-1 text-sm">{item.complainant_name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{item.officer_name || "Unassigned"} · {item.created_at ? new Date(item.created_at).toLocaleString() : "Date unavailable"}</p>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">Update status
                    <select className="h-9 rounded-lg border bg-background px-3 text-sm text-foreground transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" disabled={update.isPending} onChange={(event) => update.mutate({ reference: item.reference_no, status: event.target.value as CaseStatus })} value={item.status}>
                      {statuses.map((status) => <option key={status}>{status}</option>)}
                    </select>
                  </label>
                </motion.div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function CaseDetailRow({ reference }: { reference: string }) {
  const query = useQuery({ queryKey: ["case", reference], queryFn: () => apiRequest<{ case: CaseDetail }>(`/api/cases/${encodeURIComponent(reference)}`) })
  if (query.isPending) return <p className="p-4 text-sm text-muted-foreground">Loading case details…</p>
  if (query.isError) return <p className="p-4 text-sm text-rose-700">{query.error.message}</p>
  const item = query.data.case
  return (
    <div className="grid gap-3 bg-slate-50 p-4 text-sm dark:bg-slate-900 sm:grid-cols-2">
      <p><span className="text-muted-foreground">Incident location:</span> {item.incident_location || "—"}</p>
      <p><span className="text-muted-foreground">Incident time:</span> {item.incident_time || "—"}</p>
      <p><span className="text-muted-foreground">Contact:</span> {item.complainant_contact || "—"}</p>
      <p><span className="text-muted-foreground">Address:</span> {item.complainant_address || "—"}</p>
      <p className="sm:col-span-2"><span className="text-muted-foreground">Narrative:</span> {item.narrative || item.suspect_details_summary || "No narrative recorded."}</p>
      {item.suspects?.length ? <div className="sm:col-span-2"><p className="mb-1 font-medium">Suspects</p>{item.suspects.map((suspect) => <p key={suspect.id}>{suspect.full_name || "Unknown"} {suspect.alias ? `(${suspect.alias})` : ""} {suspect.other_details}</p>)}</div> : null}
    </div>
  )
}

function CaseRecordsPage() {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [barangay, setBarangay] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [sortField, setSortField] = useState<"reference_no" | "complainant_name" | "vehicle_details" | "status" | "incident_date" | "barangay_number" | "officer_name">("incident_date")
  const [descending, setDescending] = useState(true)
  const dateRangeInvalid = Boolean(startDate && endDate && startDate > endDate)
  const params = new URLSearchParams({ page: String(page), per_page: "20" })
  if (search) params.set("search", search)
  if (status) params.set("status", status)
  if (barangay) params.set("barangay", barangay)
  if (startDate) params.set("start_date", startDate)
  if (endDate) params.set("end_date", endDate)
  const query = useQuery({
    queryKey: ["cases", search, status, barangay, startDate, endDate, page],
    queryFn: () => apiRequest<{ cases: CaseRow[]; total: number; page: number; per_page: number; total_pages: number }>(`/api/cases?${params}`),
    enabled: !dateRangeInvalid,
  })
  const cases = query.data?.cases ?? noCaseRows
  const sortedCases = useMemo(() => [...cases].sort((a, b) => {
    const left = a[sortField] ?? ""
    const right = b[sortField] ?? ""
    const compare = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" })
    return descending ? -compare : compare
  }), [cases, descending, sortField])
  const activeFilters = [
    search ? `Search: ${search}` : "",
    status ? `Status: ${status}` : "",
    barangay ? `Barangay ${barangay}` : "",
    startDate ? `From ${startDate}` : "",
    endDate ? `To ${endDate}` : "",
  ].filter(Boolean)

  function sortBy(field: typeof sortField) {
    if (sortField === field) setDescending((value) => !value)
    else {
      setSortField(field)
      setDescending(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading description="Search, filter, and inspect case records." eyebrow="Case management" title="Case records" />
      <Card className={panelClass}>
        <CardHeader className="border-b bg-slate-50/70 pb-4 dark:bg-slate-900/60"><CardTitle className="text-base">Find a case</CardTitle><CardDescription>Combine search, status, barangay, and date range filters.</CardDescription></CardHeader>
        <CardContent className="grid items-end gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
            Search
            <Input className="h-9 text-foreground" onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Reference, name, blotter" value={search} />
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
            Status
            <select className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm font-normal text-foreground" onChange={(event) => { setStatus(event.target.value); setPage(1) }} value={status}><option value="">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
            Barangay
            <Input className="h-9 text-foreground" min="1" onChange={(event) => { setBarangay(event.target.value); setPage(1) }} placeholder="Barangay number" type="number" value={barangay} />
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
            From date
            <Input aria-label="From date" className="h-9 min-w-0 text-foreground" onChange={(event) => { setStartDate(event.target.value); setPage(1) }} type="date" value={startDate} />
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
            To date
            <Input aria-label="To date" className="h-9 min-w-0 text-foreground" min={startDate || undefined} onChange={(event) => { setEndDate(event.target.value); setPage(1) }} type="date" value={endDate} />
          </label>
        </CardContent>
      </Card>
      {dateRangeInvalid && <p className="text-sm text-rose-700" role="alert">End date must be on or after the start date.</p>}
      <Card className={panelClass}>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle className="flex items-center gap-2 text-base"><CarFront className="size-4 text-[#1e4d8c]" />Case registry</CardTitle><CardDescription>{query.data?.total ?? 0} matching records · click a row for details</CardDescription></div>
          <div className="flex flex-wrap gap-1.5">
            {activeFilters.length ? activeFilters.map((filter) => <Badge className="rounded-full bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" key={filter} variant="secondary">{filter}</Badge>) : <Badge className="rounded-full" variant="outline">All records</Badge>}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {dateRangeInvalid ? null : (query.isPending || query.isError || cases.length === 0) ? <QueryNotice empty={!query.isPending && !query.isError && cases.length === 0} error={query.error} noun="case records" pending={query.isPending} /> : (
            <>
              <p className="px-4 pt-3 text-xs text-muted-foreground sm:hidden">Scroll horizontally to view all columns.</p>
              <div className="max-h-[65vh] overflow-auto">
                <Table className="min-w-[960px]">
                  <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900"><TableRow>
                    <TableHead><SortButton active={sortField === "reference_no"} descending={descending} label="Reference" onClick={() => sortBy("reference_no")} /></TableHead>
                    <TableHead><SortButton active={sortField === "complainant_name"} descending={descending} label="Complainant" onClick={() => sortBy("complainant_name")} /></TableHead>
                    <TableHead><SortButton active={sortField === "vehicle_details"} descending={descending} label="Vehicle" onClick={() => sortBy("vehicle_details")} /></TableHead>
                    <TableHead><SortButton active={sortField === "status"} descending={descending} label="Status" onClick={() => sortBy("status")} /></TableHead>
                    <TableHead><SortButton active={sortField === "incident_date"} descending={descending} label="Incident date" onClick={() => sortBy("incident_date")} /></TableHead>
                    <TableHead><SortButton active={sortField === "barangay_number"} descending={descending} label="Barangay" onClick={() => sortBy("barangay_number")} /></TableHead>
                    <TableHead><SortButton active={sortField === "officer_name"} descending={descending} label="Officer" onClick={() => sortBy("officer_name")} /></TableHead>
                  </TableRow></TableHeader>
                  <TableBody>{sortedCases.map((item) => (
                    <Fragment key={item.reference_no}>
                      <TableRow className="cursor-pointer even:bg-slate-50/50 dark:even:bg-slate-900/30" key={item.reference_no} onClick={() => setExpanded(expanded === item.reference_no ? null : item.reference_no)}>
                        <TableCell className="font-semibold text-[#1e4d8c] dark:text-blue-300">{item.reference_no}</TableCell><TableCell>{item.complainant_name}</TableCell><TableCell className="max-w-56 truncate">{item.vehicle_details || "—"}</TableCell><TableCell><StatusBadge status={item.status} /></TableCell><TableCell>{item.incident_date || "—"}</TableCell><TableCell>{item.barangay_number ?? "—"}</TableCell><TableCell>{item.officer_name || "—"}</TableCell>
                      </TableRow>
                      {expanded === item.reference_no && <TableRow key={`${item.reference_no}-detail`}><TableCell colSpan={7} className="p-0"><CaseDetailRow reference={item.reference_no} /></TableCell></TableRow>}
                    </Fragment>
                  ))}</TableBody>
                </Table>
              </div>
              <Pager onChange={setPage} page={query.data?.page ?? page} totalPages={query.data?.total_pages ?? 1} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function ReportsPage() {
  const [period, setPeriod] = useState<"weekly" | "monthly" | "annually">("monthly")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const query = useQuery({
    queryKey: ["reports", period, startDate, endDate],
    queryFn: () => {
      const params = new URLSearchParams({ period })
      if (startDate) params.set("start_date", startDate)
      if (endDate) params.set("end_date", endDate)
      return apiRequest<{ period: string; data: Array<{ bucket: string; label: string; count: number }> }>(`/api/reports?${params}`)
    },
  })
  const reportRows = query.data?.data ?? []
  const totalReportedCases = reportRows.reduce((total, row) => total + row.count, 0)
  const peakPeriod = reportRows.reduce((peak, row) => row.count > peak.count ? row : peak, { label: "—", count: 0 })

  return (
    <div className="space-y-6">
      <PageHeading description="Explore case volumes over time with date filters." eyebrow="Analytics" title="Reports" />
      <Card className={panelClass}>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex h-9 w-fit shrink-0 items-center rounded-xl bg-muted p-1">
              {([["weekly", "Weekly"], ["monthly", "Monthly"], ["annually", "Yearly"]] as const).map(([value, label]) => (
                <Button
                  aria-pressed={period === value}
                  className={period === value
                    ? "rounded-lg bg-[#102a56] px-4 text-white shadow-sm hover:bg-[#1e4d8c] hover:text-white dark:bg-blue-500 dark:text-white dark:hover:bg-blue-400"
                    : "rounded-lg px-4 text-foreground hover:bg-background hover:text-foreground"}
                  key={value}
                  onClick={() => setPeriod(value)}
                  variant="ghost"
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="grid items-end gap-2 sm:grid-cols-[minmax(150px,1fr)_minmax(150px,1fr)_auto]">
              <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
                From date
                <Input aria-label="Start date" className="h-9 min-w-0 text-foreground" onChange={(event) => setStartDate(event.target.value)} type="date" value={startDate} />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
                To date
                <Input aria-label="End date" className="h-9 min-w-0 text-foreground" min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} type="date" value={endDate} />
              </label>
              <Button className="h-9" onClick={() => { setStartDate(""); setEndDate("") }} variant="outline">Clear range</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Optional: choose a start and end date to narrow the report. Leave both blank to include all dates.</p>
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Cases in range", totalReportedCases.toLocaleString()],
          ["Busiest period", peakPeriod.label],
          ["Peak case count", peakPeriod.count.toLocaleString()],
        ].map(([label, value], index) => (
          <motion.div key={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -3 }}>
            <Card className={panelClass}><CardContent className="p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 truncate text-xl font-semibold tabular-nums">{query.isPending ? "—" : value}</p></CardContent></Card>
          </motion.div>
        ))}
      </div>
      <Card className={panelClass}>
        <CardHeader><CardTitle className="text-base">Cases by {period === "annually" ? "year" : period === "weekly" ? "week" : "month"}</CardTitle><CardDescription>Use the controls above to switch reporting period.</CardDescription></CardHeader>
        <CardContent className="h-[360px] min-w-0">
          {query.isPending || query.isFetching ? <div className="h-full animate-pulse rounded-lg bg-muted/50" /> : query.isError ? <p className="p-4 text-sm text-rose-700">{query.error.message}</p> : (query.data.data.length === 0 ? <div className="grid h-full place-items-center rounded-lg border border-dashed text-sm text-muted-foreground">No cases found for this period.</div> : (
            <ResponsiveContainer height="100%" minWidth={0} width="100%">
              <AreaChart data={[...query.data.data].reverse()} key={period} margin={{ left: 0, right: 16, top: 12, bottom: 30 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis angle={-20} dataKey="label" height={56} interval={0} stroke="var(--muted-foreground)" textAnchor="end" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} />
                <YAxis allowDecimals={false} stroke="var(--muted-foreground)" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: "0.75rem",
                    color: "var(--popover-foreground)",
                  }}
                  cursor={{ fill: "rgba(30,77,140,.08)" }}
                  itemStyle={{ color: "var(--popover-foreground)" }}
                  labelStyle={{ color: "var(--popover-foreground)", fontWeight: 600 }}
                />
                <defs>
                  <linearGradient id="reportArea" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#1e4d8c" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#1e4d8c" stopOpacity={0.015} />
                  </linearGradient>
                </defs>
                <Area activeDot={{ r: 6 }} dataKey="count" fill="url(#reportArea)" name="Cases" stroke="#1e4d8c" strokeWidth={3} type="monotone" />
              </AreaChart>
            </ResponsiveContainer>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function ActivityLogPage() {
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ["activity-log", page],
    queryFn: () => apiRequest<{ logs: ActivityRow[]; page: number; total_pages: number; total: number }>(`/api/activity-log?page=${page}&per_page=25`),
  })
  function actionStyle(action: string) {
    const key = action.toLowerCase()
    if (key.includes("delete") || key.includes("failed")) return "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"
    if (key.includes("create") || key.includes("login")) return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
    if (key.includes("update") || key.includes("status")) return "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200"
    return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
  }

  return (
    <div className="space-y-6">
      <PageHeading description="Auditable record of account and case-management actions." eyebrow="Audit trail" title="Activity log" />
      <Card className={panelClass}>
        <CardHeader><CardTitle className="text-base">Recent actions</CardTitle><CardDescription>{query.data?.total ?? 0} activity records</CardDescription></CardHeader>
        <CardContent className="p-0">
          {(query.isPending || query.isError || query.data?.logs.length === 0) ? <QueryNotice empty={!query.isPending && !query.isError && query.data?.logs.length === 0} error={query.error} noun="activity records" pending={query.isPending} /> : (
            <>
              <div className="relative divide-y before:absolute before:bottom-6 before:left-[calc(10rem+0.875rem)] before:top-6 before:w-px before:bg-blue-100 max-sm:before:left-[1.4rem] dark:before:bg-blue-950">{query.data?.logs.map((item, index) => (
                <motion.div animate={{ opacity: 1, x: 0 }} className="group flex flex-col gap-2 p-4 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-start dark:hover:bg-slate-800/40" initial={{ opacity: 0, x: -8 }} key={item.id} transition={{ delay: index * 0.02 }}>
                  <div className="flex w-40 shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <span className="relative z-10 size-2 rounded-full bg-[#1e4d8c] ring-4 ring-white transition-transform group-hover:scale-125 dark:ring-slate-900" />
                    {new Date(item.created_at).toLocaleString()}
                  </div>
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{item.username}</span><Badge className={actionStyle(item.action)}>{item.action}</Badge></div><p className="mt-1 break-words text-sm text-muted-foreground">{item.description}</p></div>
                </motion.div>
              ))}</div>
              <Pager onChange={setPage} page={query.data?.page ?? page} totalPages={query.data?.total_pages ?? 1} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function HotspotsPage() {
  const query = useQuery({
    queryKey: ["hotspots"],
    queryFn: () => apiRequest<{ hotspots: Hotspot[]; districts: Array<{ district_id: number; district_name: string; barangay_range: string }>; statistics: Record<string, number> }>("/api/hotspots"),
  })
  const [selected, setSelected] = useState<number | null>(null)
  const selectedHotspot = query.data?.hotspots.find((item) => item.barangay_number === selected)
  const markers = useMemo(() => query.data?.hotspots ?? [], [query.data?.hotspots])
  const point = (number: number): [number, number] | null => {
    if (number === 1) return [14.6341, 120.9789]
    if (number === 2) return [14.6313, 120.9756]
    return null
  }
  const riskColor = (risk: string) => risk === "high_risk" ? "#dc2626" : risk === "medium_risk" ? "#d97706" : "#16a34a"

  return (
    <div className="space-y-6">
      <PageHeading description="Incident concentrations by barangay and district." eyebrow="Geographic analysis" title="Carnapping hotspots" />
      {query.isError && <p className="text-sm text-rose-700">{query.error.message}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Total incidents", query.data?.statistics.total_incidents ?? 0, "All recorded incidents", "from-blue-50 to-white dark:from-blue-950/50 dark:to-slate-900"],
          ["Hotspot barangays", query.data?.statistics.hotspot_locations ?? 0, "Areas with reported cases", "from-amber-50 to-white dark:from-amber-950/40 dark:to-slate-900"],
          ["High-risk areas", query.data?.statistics.high_risk_areas ?? 0, "Requires closer monitoring", "from-rose-50 to-white dark:from-rose-950/40 dark:to-slate-900"],
        ].map(([label, value, note, tone], index) => <motion.div key={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -3 }}><Card className={`overflow-hidden rounded-2xl border-0 bg-gradient-to-br ${tone} shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-800`}><CardContent className="relative p-5"><span className="absolute -right-3 -top-5 text-7xl font-black text-slate-900/[0.035] dark:text-white/[0.04]">{String(index + 1).padStart(2, "0")}</span><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-3xl font-bold tabular-nums">{query.isPending ? "—" : value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></CardContent></Card></motion.div>)}
      </div>
      {query.isPending ? <Card className={`${panelClass} h-96 animate-pulse bg-muted/40`} /> : (
        <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
          <Card className={`${panelClass} overflow-hidden`}>
            <CardHeader><CardTitle className="text-base">Manila incident map</CardTitle><CardDescription>Click a mapped marker for details. Barangays without verified coordinates remain in the list.</CardDescription></CardHeader>
            <CardContent className="p-0">
              <MapContainer center={[14.5994, 120.9842]} zoom={12} scrollWheelZoom={false} className="h-[420px] w-full rounded-b-xl">
                <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  className="absolute bottom-4 left-4 z-[1000] space-y-2 rounded-lg bg-white/95 p-3 text-xs shadow-lg dark:bg-slate-900/95"
                  initial={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.2 }}
                >
                  <p className="font-semibold">Risk level</p>
                  {[["High risk", "#dc2626"], ["Medium risk", "#d97706"], ["Low risk", "#16a34a"]].map(([label, color]) => (
                    <div className="flex items-center gap-2" key={label}><span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />{label}</div>
                  ))}
                </motion.div>
                {markers.map((item) => {
                  const position = point(item.barangay_number)
                  if (!position) return null
                  return <CircleMarker center={position} eventHandlers={{ click: () => setSelected(item.barangay_number) }} key={item.barangay_number} pathOptions={{ color: riskColor(item.status), fillColor: riskColor(item.status), fillOpacity: 0.65 }} radius={Math.min(20, 7 + item.incident_count)}>
                    <MapTooltip>{item.barangay_name ?? `Barangay ${item.barangay_number}`} · {item.incident_count} incidents</MapTooltip>
                  </CircleMarker>
                })}
              </MapContainer>
            </CardContent>
          </Card>
          <Card className={panelClass}>
            <CardHeader><CardTitle className="text-base">Barangay risk list</CardTitle><CardDescription>Select a barangay to highlight its summary.</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {query.data?.hotspots.length ? query.data.hotspots.map((item) => (
                <motion.button animate={{ opacity: 1, x: 0 }} className={`w-full rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:bg-muted/50 hover:shadow-sm ${selected === item.barangay_number ? "border-[#1e4d8c] bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-950/30 dark:ring-blue-900" : ""}`} initial={{ opacity: 0, x: 8 }} key={item.barangay_number} onClick={() => setSelected(item.barangay_number)} transition={{ duration: 0.18 }}>
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{item.barangay_name ?? `Barangay ${item.barangay_number}`}</span><Badge style={{ backgroundColor: riskColor(item.status), color: "white" }}>{item.status.replace("_", " ")}</Badge></div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.district_name} · {item.incident_count} incidents</p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.resolution_rate ?? "Resolution rate unavailable"}</p>
                </motion.button>
              )) : <QueryNotice empty noun="hotspots" pending={false} />}
              {selectedHotspot && <div className="rounded-lg bg-muted/50 p-3 text-sm"><p className="font-medium">Selected: Barangay {selectedHotspot.barangay_number}</p><p className="text-muted-foreground">Last incident: {selectedHotspot.last_incident ? new Date(selectedHotspot.last_incident).toLocaleDateString() : "—"}</p></div>}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

function BackupsPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ["backups"], queryFn: () => apiRequest<{ backups: BackupRow[] }>("/api/backups") })
  const [confirmTarget, setConfirmTarget] = useState<{ name: string; restore: boolean } | null>(null)
  const backups = query.data?.backups ?? []
  const totalSize = backups.reduce((total, backup) => total + backup.size_mb, 0)
  const newestBackup = backups[0]
  const create = useMutation({
    mutationFn: () => apiRequest<{ filename: string }>("/api/backups", { method: "POST" }),
    onSuccess: async (result) => {
      toast.success(`Backup created: ${result.filename}`)
      await qc.invalidateQueries({ queryKey: ["backups"] })
    },
    onError: (error) => toast.error(error.message),
  })
  const action = useMutation({
    mutationFn: ({ name, method, restore }: { name: string; method: "DELETE" | "POST"; restore?: boolean }) =>
      apiRequest<{ message: string }>(restore ? `/api/backups/${encodeURIComponent(name)}/restore` : `/api/backups/${encodeURIComponent(name)}`, { method }),
    onSuccess: async (result) => {
      toast.success(result.message)
      await qc.invalidateQueries({ queryKey: ["backups"] })
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <div className="space-y-6">
      <PageHeading action={<Button disabled={create.isPending} onClick={() => create.mutate()}><FilePlus2 className="mr-2 size-4" />{create.isPending ? "Creating backup…" : "Create backup"}</Button>} description="Create, download, restore, or remove database backup files." eyebrow="System administration" title="Database backups" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Available backups", query.isPending ? "—" : String(backups.length), "SQL files ready to manage"],
          ["Stored size", query.isPending ? "—" : `${totalSize.toFixed(2)} MB`, "Combined backup file size"],
          ["Most recent", query.isPending ? "—" : newestBackup ? new Date(newestBackup.created_at).toLocaleDateString() : "No backups yet", newestBackup?.name ?? "Create a backup to get started"],
        ].map(([label, value, note], index) => (
          <motion.div key={label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} whileHover={{ y: -3 }}>
            <Card className={panelClass}><CardContent className="p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 truncate text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 truncate text-xs text-muted-foreground">{note}</p></CardContent></Card>
          </motion.div>
        ))}
      </div>
      {create.isPending && <Card aria-live="polite" className={panelClass} role="status"><CardContent className="space-y-2 p-4"><div className="flex justify-between text-sm"><span>Creating database backup…</span><span className="animate-pulse">Working</span></div><div className="h-2 overflow-hidden rounded bg-muted"><motion.div animate={{ x: ["-100%", "300%"] }} className="h-full w-1/3 rounded bg-[#1e4d8c]" transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity }} /></div></CardContent></Card>}
      <Card className={panelClass}>
        <CardHeader className="border-b bg-slate-50/70 dark:bg-slate-900/60"><CardTitle className="text-base">Backup library</CardTitle><CardDescription>Download, restore, or remove a saved database snapshot.</CardDescription></CardHeader>
        <CardContent className="p-0">
          {(query.isPending || query.isError || query.data?.backups.length === 0) ? <QueryNotice empty={!query.isPending && !query.isError && query.data?.backups.length === 0} error={query.error} noun="backups" pending={query.isPending} /> : (
            <Table>
              <TableHeader><TableRow><TableHead>Filename</TableHead><TableHead>Created</TableHead><TableHead>Size</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{query.data?.backups.map((item) => (
                <TableRow key={item.name}>
                  <TableCell className="font-medium">{item.name}</TableCell><TableCell>{new Date(item.created_at).toLocaleString()}</TableCell><TableCell>{item.size_mb.toFixed(2)} MB</TableCell>
                  <TableCell><div className="flex justify-end gap-2">
                    <Button onClick={() => window.open(`/api/backups/${encodeURIComponent(item.name)}/download`, "_blank", "noopener")} size="sm" variant="outline"><Download className="mr-1 size-4" />Download</Button>
                    <Button disabled={action.isPending} onClick={() => setConfirmTarget({ name: item.name, restore: true })} size="sm" variant="outline"><ShieldCheck className="mr-1 size-4" />Restore</Button>
                    <Button disabled={action.isPending} onClick={() => setConfirmTarget({ name: item.name, restore: false })} size="icon" variant="ghost"><Trash2 className="size-4 text-rose-600" /></Button>
                  </div></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {confirmTarget && (
        <ConfirmActionDialog
          confirmLabel={confirmTarget.restore ? "Restore backup" : "Delete backup"}
          description={confirmTarget.restore
            ? `Restore from ${confirmTarget.name}? This replaces the current database contents.`
            : `Permanently delete ${confirmTarget.name}? This action cannot be undone.`}
          onConfirm={() => {
            action.mutate({ name: confirmTarget.name, method: confirmTarget.restore ? "POST" : "DELETE", restore: confirmTarget.restore })
            setConfirmTarget(null)
          }}
          onOpenChange={(open) => { if (!open) setConfirmTarget(null) }}
          open
          pending={action.isPending}
          title={confirmTarget.restore ? "Restore database backup?" : "Delete backup?"}
        />
      )}
    </div>
  )
}

export function PageForPath({ path, user }: { path: string; user: AuthUser }) {
  switch (path) {
    case "/":
      return <DashboardPage user={user} />
    case "/cases/new":
      return <ProcessCasePage />
    case "/queue":
      return <QueuePage />
    case "/admin/cases":
      return <CaseRecordsPage />
    case "/manage-users":
      return <ManageUsersPage currentUser={user} />
    case "/reports":
      return <ReportsPage />
    case "/activity-log":
      return <ActivityLogPage />
    case "/hotspots":
      return <HotspotsPage />
    case "/database/backups":
      return <BackupsPage />
    default:
      return <QueryNotice empty noun="pages" pending={false} />
  }
}
