import { BarChart3, BookOpen, Code2, LayoutDashboard, Settings, Trophy } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { isNavActive } from './navRoutes'

const NAV_ITEMS = [
  { to: '/home', icon: LayoutDashboard, label: '学习' },
  { to: '/workspace', icon: Code2, label: '编码练习' },
  { to: '/progress', icon: Trophy, label: '刷题进度' },
  { to: '/knowledge', icon: BarChart3, label: '知识图谱' },
  { to: '/notebook', icon: BookOpen, label: '学习笔记' },
  { to: '/settings', icon: Settings, label: '设置' },
] as const

export default function MobileTabBar() {
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="主导航"
      className="flex shrink-0 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV_ITEMS.map(({ to, icon: Icon, label }) => {
        const active = isNavActive(to, pathname)
        return (
          <Link
            key={to}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={`relative flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 pb-1 pt-1.5 text-[10.5px] leading-3 tracking-cn transition-colors duration-150
             ${active
               ? 'font-medium text-accent'
               : 'text-text-secondary hover:text-text-primary'}`}
          >
            {active && <span className="absolute left-3 right-3 top-0 h-[2px] rounded-full bg-accent" />}
            <Icon size={19} className="shrink-0" />
            <span className="max-w-full truncate">{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
