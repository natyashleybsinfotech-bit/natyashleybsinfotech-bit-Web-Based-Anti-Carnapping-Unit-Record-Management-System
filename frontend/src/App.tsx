import { useState, type FormEvent } from "react"
import {
  Activity,
  Archive,
  BarChart3,
  CarFront,
  ClipboardList,
  Eye,
  EyeOff,
  FilePlus2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  Moon,
  Shield,
  Sun,
  Users,
} from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AnimatePresence, motion } from "framer-motion"
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom"
import { useTheme } from "next-themes"
import { toast } from "sonner"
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
import { ApiRequestError, apiRequest } from "@/lib/api"
import type { AuthSession, AuthUser } from "@/lib/types"
import { PageForPath } from "@/pages"

const navigation = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/cases/new", label: "Process Case", icon: FilePlus2 },
  { to: "/queue", label: "Queue", icon: ClipboardList },
  { to: "/admin/cases", label: "Case Records", icon: CarFront },
  { to: "/manage-users", label: "Manage Users", icon: Users, admin: true },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/activity-log", label: "Activity Log", icon: Activity, admin: true },
  { to: "/hotspots", label: "Hotspots Map", icon: MapPinned, admin: true },
  { to: "/database/backups", label: "Database Backups", icon: Archive, admin: true },
]

const pageNames: Record<string, string> = {
  "/cases/new": "Process Case",
  "/queue": "Queue",
  "/admin/cases": "Case Records",
  "/manage-users": "Manage Users",
  "/reports": "Reports",
  "/activity-log": "Activity Log",
  "/hotspots": "Hotspots Map",
  "/database/backups": "Database Backups",
}

function LoginPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const login = useMutation({
    mutationFn: () =>
      apiRequest<AuthSession>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
        },
      ),
    onSuccess: async (result) => {
      queryClient.setQueryData<AuthSession>(["session"], result)
      navigate("/")
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to sign in.")
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    login.mutate()
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 p-5 dark:bg-slate-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(30,77,140,0.12),_transparent_55%)]" />
      <Card className="relative w-full max-w-md rounded-2xl border-0 shadow-xl shadow-slate-900/10">
        <CardHeader className="items-center gap-4 pb-2 pt-9 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-[#102a56] text-[#e2bd65] shadow-lg">
            <Shield aria-hidden="true" className="size-9" />
          </div>
          <div className="space-y-1">
            <CardTitle className="text-xl font-bold tracking-tight">
              Anti-Carnapping Unit
            </CardTitle>
            <CardDescription>Manila Police District · Record Management</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-8 pb-8 pt-5">
          <form className="space-y-4" onSubmit={submit}>
            <label className="block space-y-1.5 text-sm font-medium">
              Username
              <Input
                autoComplete="username"
                autoFocus
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                required
                value={username}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Password
              <div className="relative">
                <Input
                  autoComplete="current-password"
                  className="pr-12"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted-foreground hover:text-foreground"
                  onClick={() => setShowPassword((visible) => !visible)}
                  type="button"
                >
                  {showPassword
                    ? <EyeOff aria-hidden="true" className="size-4" />
                    : <Eye aria-hidden="true" className="size-4" />}
                </button>
              </div>
            </label>
            <Button className="h-11 w-full rounded-lg bg-[#102a56] hover:bg-[#1e4d8c]" disabled={login.isPending}>
              {login.isPending ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          <Link
            className="mt-4 block text-center text-sm font-medium text-[#1e4d8c] hover:underline"
            to="/forgot-password"
          >
            Forgot password?
          </Link>
          <p className="mt-6 text-center text-xs text-muted-foreground">
            Authorized personnel only
          </p>
        </CardContent>
      </Card>
    </main>
  )
}

function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")
  const reset = useMutation({
    mutationFn: () =>
      apiRequest<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ username, email }),
      }),
    onSuccess: (result) => {
      toast.success(result.message)
      navigate("/login")
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to reset password.")
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    reset.mutate()
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 p-5 dark:bg-slate-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(30,77,140,0.12),_transparent_55%)]" />
      <Card className="relative w-full max-w-md rounded-2xl border-0 shadow-xl shadow-slate-900/10">
        <CardHeader className="items-center gap-4 pb-2 pt-9 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-[#102a56] text-[#e2bd65] shadow-lg">
            <KeyRound aria-hidden="true" className="size-9" />
          </div>
          <div className="space-y-1">
            <CardTitle className="text-xl font-bold tracking-tight">
              Reset your password
            </CardTitle>
            <CardDescription>
              Enter your account username and registered email address.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-8 pb-8 pt-5">
          <form className="space-y-4" onSubmit={submit}>
            <label className="block space-y-1.5 text-sm font-medium">
              Username
              <Input
                autoComplete="username"
                autoFocus
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                required
                value={username}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Registered email
              <Input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your registered email"
                required
                type="email"
                value={email}
              />
            </label>
            <Button
              className="h-11 w-full rounded-lg bg-[#102a56] hover:bg-[#1e4d8c]"
              disabled={reset.isPending}
              type="submit"
            >
              {reset.isPending ? "Sending..." : "Send temporary password"}
            </Button>
          </form>
          <Link
            className="mt-4 block text-center text-sm font-medium text-[#1e4d8c] hover:underline"
            to="/login"
          >
            Back to sign in
          </Link>
        </CardContent>
      </Card>
    </main>
  )
}

function RequiredPasswordChangePage({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const changePassword = useMutation({
    mutationFn: () =>
      apiRequest<{ message: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      }),
    onSuccess: () => {
      queryClient.setQueryData<AuthSession>(["session"], {
        user,
        force_password_change: false,
      })
      toast.success("Password updated. Your account is ready.")
      navigate("/")
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to update password.")
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      toast.error("The passwords do not match.")
      return
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      toast.error("Use at least 8 characters with uppercase, lowercase, and a number.")
      return
    }
    changePassword.mutate()
  }

  const logout = useMutation({
    mutationFn: () =>
      apiRequest<{ message: string }>("/api/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.setQueryData(["session"], null)
      navigate("/login")
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 p-5 dark:bg-slate-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(30,77,140,0.14),_transparent_55%)]" />
      <Card className="relative w-full max-w-lg rounded-2xl border-0 shadow-xl shadow-slate-900/10">
        <CardHeader className="items-center gap-4 pb-2 pt-9 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-[#102a56] text-[#e2bd65] shadow-lg">
            <KeyRound aria-hidden="true" className="size-8" />
          </div>
          <div className="space-y-2">
            <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">FIRST SIGN-IN SETUP</Badge>
            <CardTitle className="text-2xl font-bold tracking-tight">Set your personal password</CardTitle>
            <CardDescription className="text-sm leading-6">
              Welcome, {user.full_name}. This newly issued account must have its temporary password
              replaced before you can access the system.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-8 pb-8 pt-5">
          <form className="space-y-4" onSubmit={submit}>
            <label className="block space-y-1.5 text-sm font-medium">
              New password
              <Input
                autoComplete="new-password"
                autoFocus
                onChange={(event) => setNewPassword(event.target.value)}
                required
                type="password"
                value={newPassword}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Confirm new password
              <Input
                autoComplete="new-password"
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                type="password"
                value={confirmPassword}
              />
            </label>
            <p className="text-xs leading-5 text-muted-foreground">
              Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.
            </p>
            <Button
              className="h-11 w-full rounded-lg bg-[#102a56] hover:bg-[#1e4d8c]"
              disabled={changePassword.isPending}
              type="submit"
            >
              {changePassword.isPending ? "Updating password..." : "Update password and continue"}
            </Button>
          </form>
          <Button
            className="mt-3 w-full"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            type="button"
            variant="ghost"
          >
            <LogOut aria-hidden="true" className="mr-2 size-4" />
            Sign out
          </Button>
        </CardContent>
      </Card>
    </main>
  )
}

function Workspace({ user }: { user: AuthUser }) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { resolvedTheme, setTheme } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const logout = useMutation({
    mutationFn: () =>
      apiRequest<{ message: string }>("/api/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.setQueryData(["session"], null)
      navigate("/login")
    },
    onError: (error) => toast.error(error.message),
  })
  const visibleNavigation = navigation.filter(
    (item) => !item.admin || user.role === "admin",
  )

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:flex">
      <aside className="bg-[#102a56] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-white/10 text-[#e2bd65]">
            <Shield aria-hidden="true" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">ANTI-CARNAPPING</p>
            <p className="text-[11px] text-blue-200">MANILA POLICE DISTRICT</p>
          </div>
        </div>
        <div className="flex items-center justify-between px-4 py-3 lg:hidden">
          <span className="text-xs font-semibold uppercase tracking-wider text-blue-200">
            Navigation
          </span>
          <Button
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            className="text-white hover:bg-white/10"
            onClick={() => setMenuOpen(!menuOpen)}
            size="icon"
            variant="ghost"
          >
            <Menu className="size-5" />
          </Button>
        </div>
        <nav className={`${menuOpen ? "flex" : "hidden"} flex-col gap-1 overflow-y-auto px-3 pb-3 lg:flex lg:min-h-0 lg:flex-1 lg:py-5`}>
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-300/70">Workspace</p>
          {visibleNavigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 ${
                  isActive
                    ? "translate-x-0.5 bg-white font-medium text-[#102a56] shadow-md shadow-blue-950/15"
                    : "text-blue-100 hover:translate-x-0.5 hover:bg-white/10 hover:text-white"
                }`
              }
              end={end}
              key={to}
              onClick={() => setMenuOpen(false)}
              to={to}
            >
              <Icon aria-hidden="true" className="size-4 transition-transform group-hover:scale-110" />
              {label}
            </NavLink>
          ))}
          <div className="mt-auto border-t border-white/10 pt-4">
            <Button
              aria-label="Sign out"
              className="w-full justify-start gap-3 rounded-xl text-blue-100 transition-colors hover:bg-rose-500/15 hover:text-rose-100"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              variant="ghost"
            >
              <LogOut className="size-4" />
              {logout.isPending ? "Signing out…" : "Sign out"}
            </Button>
          </div>
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 sm:px-8">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>MPD</span>
            <span>/</span>
            <span className="font-medium text-foreground">
              {pageNames[location.pathname] ?? "Dashboard"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              aria-label="Toggle dark mode"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              size="icon"
              variant="ghost"
            >
              {resolvedTheme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <div className="hidden size-9 items-center justify-center rounded-full bg-[#102a56] text-xs font-semibold text-white sm:flex">
              {user.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
            </div>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">{user.full_name}</p>
              <p className="text-xs capitalize text-muted-foreground">{user.role} account</p>
            </div>
            <Badge className="bg-blue-50 text-[#1e4d8c] dark:bg-blue-950 dark:text-blue-200">
              {user.role}
            </Badge>
          </div>
        </header>
        <main className="mx-auto min-h-[calc(100vh-4rem)] max-w-7xl bg-[radial-gradient(ellipse_at_12%_0%,rgba(30,77,140,0.045),transparent_35%)] p-5 sm:p-8 dark:bg-[radial-gradient(ellipse_at_12%_0%,rgba(30,77,140,0.12),transparent_35%)]">
          <AnimatePresence mode="wait">
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              initial={{ opacity: 0, y: 4 }}
              key={location.pathname}
              transition={{ duration: 0.18 }}
            >
              <Routes>
                <Route element={<PageForPath path="/" user={user} />} path="/" />
                <Route element={<Navigate replace to="/" />} path="/login" />
                {Object.keys(pageNames).map((path) => (
                  <Route
                    element={<PageForPath path={path} user={user} />}
                    key={path}
                    path={path}
                  />
                ))}
                <Route element={<NavigateToDashboard />} path="*" />
              </Routes>
            </motion.div>
          </AnimatePresence>
          <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-muted-foreground dark:border-slate-800">
            <Link className="hover:text-foreground" to="/">
              Anti-Carnapping Unit Record Management System
            </Link>
          </footer>
        </main>
      </div>
    </div>
  )
}

function NavigateToDashboard() {
  return <Link className="text-sm text-[#1e4d8c] underline" to="/">Return to dashboard</Link>
}

function App() {
  const location = useLocation()
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      try {
        return await apiRequest<AuthSession>("/api/auth/me")
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) return null
        throw error
      }
    },
    retry: false,
  })

  if (session.isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1e4d8c] border-t-transparent" />
      </main>
    )
  }

  if (session.isError && !(session.error instanceof ApiRequestError && session.error.status === 401)) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 dark:bg-slate-950">
        <Card className="max-w-lg rounded-xl">
          <CardHeader>
            <CardTitle>Could not reach the API</CardTitle>
            <CardDescription>{session.error.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => void session.refetch()}>Try again</Button>
          </CardContent>
        </Card>
      </main>
    )
  }

  if (!session.data) {
    return location.pathname === "/forgot-password"
      ? <ForgotPasswordPage />
      : <LoginPage />
  }
  return session.data.force_password_change
    ? <RequiredPasswordChangePage user={session.data.user} />
    : <Workspace user={session.data.user} />
}

export default App
