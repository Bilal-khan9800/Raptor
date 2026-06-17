import React, {useEffect, useState} from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import axios from '../../utils/axios'
import {toast} from 'react-toastify'

import SideBarItem from './sidebar-item'
import './styles.css'
import LogoutIcon from '../../assets/icons/logout.svg'

function SideBar({menu}) {
    const location = useLocation()
    const navigate = useNavigate()

    const [active, setActive] = useState(1)
    const [subActive, setSubActive] = useState(active)
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
    const [isCollapsed, setIsCollapsed] = useState(false)
    const [openDropdownId, setOpenDropdownId] = useState(null)

    useEffect(() => {
        menu.forEach((element) => {
            if (location.pathname === element.path) {
                setActive(element.id)
            }
            // Check subitems
            if (element.subItems) {
                element.subItems.forEach((subItem) => {
                    if (location.pathname === subItem.path) {
                        setActive(element.id)
                        setSubActive(subItem.id)
                        // Auto-open the dropdown for the active item
                        setOpenDropdownId(element.id)
                    }
                })
            }
        })
    }, [location.pathname, menu])

    // Handle window resize for responsive behavior
    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth <= 1024) {
                setIsCollapsed(true)
            } else {
                setIsCollapsed(false)
            }
        }

        handleResize()
        window.addEventListener('resize', handleResize)
        return () => window.removeEventListener('resize', handleResize)
    }, [])

    const __navigate = (id) => {
        setActive(id)
        // Close mobile menu after navigation
        if (window.innerWidth <= 768) {
            setIsMobileMenuOpen(false)
        }
    }

    const toggleDropdown = (id) => {
        // If clicking the same dropdown, close it
        if (openDropdownId === id) {
            setOpenDropdownId(null)
        } else {
            // Close previous dropdown and open the new one
            setOpenDropdownId(id)
            // Also set this item as active so it gets highlighted
            setActive(id)
        }
    }

    const logout = async () => {
        try {
            const response = await axios.get('/api/user/logout')
            if (response.status === 200) {
                toast.success('Logged out successfully')
                navigate('/')
            }
        } catch (error) {
            console.error('Logout error:', error)
            toast.error('Failed to logout')
        }
    }

    const toggleMobileMenu = () => {
        setIsMobileMenuOpen(!isMobileMenuOpen)
    }

    const toggleCollapse = () => {
        setIsCollapsed(!isCollapsed)
    }

    return (
        <>
            {/* Mobile Menu Toggle */}
            <div className="mobile-menu-toggle" onClick={toggleMobileMenu}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="3" y1="6" x2="21" y2="6"></line>
                    <line x1="3" y1="12" x2="21" y2="12"></line>
                    <line x1="3" y1="18" x2="21" y2="18"></line>
                </svg>
            </div>

            {/* Mobile Overlay */}
            {isMobileMenuOpen && (
                <div
                    className="sidebar-overlay"
                    onClick={() => setIsMobileMenuOpen(false)}
                />
            )}

            <nav className={`sidebar ${isMobileMenuOpen ? 'open' : ''} ${isCollapsed ? 'collapsed' : ''}`}>
                <div className="sidebar-container">
                    <div className="sidebar-logo-container">
                        {/* Logo placeholder - can be replaced with actual logo */}
                        <div className="text-h3" style={{
                            background: 'linear-gradient(135deg, var(--color-primary), var(--color-info))',
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text'
                        }}>
                            AZ3 Admin
                        </div>
                    </div>

                    <div className="sidebar-container">
                        <div className="sidebar-items">
                            {menu.map((item, index) => (
                                <div key={index}>
                                    <SideBarItem
                                        active={item.id === active}
                                        item={item}
                                        __navigate={__navigate}
                                        subActive={subActive}
                                        setSubActive={setSubActive}
                                        isCollapsed={isCollapsed}
                                        isDropdownOpen={openDropdownId === item.id}
                                        toggleDropdown={toggleDropdown}
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="sidebar-footer" onClick={logout}>
                            <span className="sidebar-item-label">Logout</span>
                            <img
                                src={LogoutIcon}
                                alt="icon-logout"
                                className="sidebar-item-icon"
                            />
                        </div>
                    </div>
                </div>
            </nav>
        </>
    )
}

export default SideBar
