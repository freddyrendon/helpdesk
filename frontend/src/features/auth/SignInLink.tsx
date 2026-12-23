import { Link } from 'react-router'

export function SignInLink({ children = 'Back to log in' }: { children?: string }) {
  return (
    <Link to="/login" className="font-medium text-primary hover:underline">
      {children}
    </Link>
  )
}
