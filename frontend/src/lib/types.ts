export interface AuthUser {
  id: number
  full_name: string
  username: string
  role: "admin" | "officer"
}

export interface AuthSession {
  user: AuthUser
  force_password_change: boolean
}

export interface DashboardStats {
  role: "admin" | "officer"
  total_cases?: number
  unsolved_cases?: number
  solved_cases?: number
  cleared_cases?: number
  my_cases?: number
  my_unsolved?: number
  my_solved?: number
  my_cleared?: number
  resolution_rate?: number
  officer_workload?: Array<{ name: string; cases: number }>
  recent_cases?: Array<{
    reference_no: string
    complainant_name: string
    status: string
  }>
  my_recent_cases?: Array<{
    reference_no: string
    complainant_name: string
    status: string
  }>
  case_status_data?: {
    unsolved: number
    solved: number
    cleared: number
  }
}
