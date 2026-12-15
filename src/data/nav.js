// Navigation config. Each item lists the roles that may see it.
// admin + owner see everything; staff sees Rentals only.
export const navItems = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid', roles: ['admin', 'owner'] },
  { key: 'watches', label: 'Watch repairs', icon: 'watch', roles: ['admin', 'owner'] },
  { key: 'intake', label: 'New intake', icon: 'plus', roles: ['admin', 'owner'] },
  { key: 'customers', label: 'Customers', icon: 'users', roles: ['admin', 'owner'] },
  { key: 'rentals', label: 'Rentals', icon: 'home', roles: ['admin', 'owner', 'staff'] },
  { key: 'finances', label: 'Finances', icon: 'chart', roles: ['admin', 'owner'] },
  { key: 'activity', label: 'Activity log', icon: 'activity', roles: ['admin', 'owner'] },
]

// Where each role lands by default.
export const homeRoute = (role) => (role === 'staff' ? 'rentals' : 'dashboard')

// May this role open this route?
export const canSee = (role, key) => {
  const item = navItems.find((n) => n.key === key)
  return item ? item.roles.includes(role) : false
}
