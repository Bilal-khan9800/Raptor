import React from 'react'
import {Link} from 'react-router-dom'
import Arrow from '../../assets/icons/dropdown.png'
import './styles.css'

const SideBarItem = ({
                         item,
                         active,
                         __navigate,
                         subActive,
                         setSubActive,
                         isCollapsed,
                         isDropdownOpen,
                         toggleDropdown
                     }) => {

    return (
        <>
            {item?.subItems ? (
                <>
                    <div
                        className={active ? 'sidebar-item-active' : 'sidebar-item'}
                        style={{justifyContent: 'space-between'}}
                        onClick={() => {
                            if (!isCollapsed) {
                                toggleDropdown(item.id)
                            }
                        }}
                    >
                        <div style={{display: 'flex', alignItems: 'center'}}>
                            <img
                                src={item.icon}
                                alt={`icon-${item.icon}`}
                                className="sidebar-item-icon"
                            />
                            {!isCollapsed && <span className="sidebar-item-label">{item.title}</span>}
                        </div>

                        {!isCollapsed && (
                            <div>
                                <img
                                    src={Arrow}
                                    alt={`icon-${item.icon}`}
                                    className={
                                        isDropdownOpen ? 'dropdown-icon-rotate' : 'dropdown-icon'
                                    }
                                />
                            </div>
                        )}
                    </div>
                    {isDropdownOpen && !isCollapsed && (
                        <div className="sidebar-submenu">
                            {item?.subItems?.map((value) => {
                                return (
                                    <div
                                        key={value.id}
                                        onClick={() => {
                                            setSubActive(value.id)
                                            __navigate(item.id)
                                        }}
                                    >
                                        <Link
                                            to={value.path}
                                            className={
                                                value.id === subActive
                                                    ? 'sidebar-item-active'
                                                    : 'sidebar-item'
                                            }
                                        >
                                            <img
                                                src={value.icon}
                                                alt={`icon-${value.icon}`}
                                                className="sidebar-item-icon"
                                            />
                                            <span className="sidebar-item-label">{value.title}</span>
                                        </Link>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            ) : (
                <div
                    onClick={() => {
                        __navigate(item.id)
                        setSubActive(1)
                    }}
                >
                    <Link
                        to={item.path}
                        className={active ? 'sidebar-item-active' : 'sidebar-item'}
                    >
                        <img
                            src={item.icon}
                            alt={`icon-${item.icon}`}
                            className="sidebar-item-icon"
                        />
                        {!isCollapsed && <span className="sidebar-item-label">{item.title}</span>}
                    </Link>
                </div>
            )}
        </>
    )
}

export default SideBarItem

