import React, {useEffect, useState} from 'react'
import axios from '../../utils/axios'
import {IoRefreshOutline} from 'react-icons/io5'
import './styles.css'

function DashboardHeader({btnText, pageTitle, headerButtons, onRoleChange}) {
    const [Version, setVersion] = useState('')
    const [currentRole, setCurrentRole] = useState('')

    const CheckAdmin = async () => {
        try {
            let response = await axios.get('/api/session/role')
            const role = response.data.currentRole
            setCurrentRole(role)
            if (onRoleChange) {
                onRoleChange(role)
            }
        } catch (error) {
            // Error fetching role
        }
    }

    const CheckVersion = async () => {
        try {
            let response = await axios.get('/api/version')
            setVersion(response.data.versionNumber)
        } catch (error) {
            // Error fetching version
        }
    }

    useEffect(() => {
        CheckAdmin()
        CheckVersion()
    }, [])

    const refresh = () => {
        window.location.reload(false)
    }

    return (
        <div className="dashbord-header-container">
            <div className="dashbord-header-left">
                {pageTitle && <h2 className="dashbord-header-title">{pageTitle}</h2>}
                {headerButtons && <div className="dashbord-header-custom-buttons">{headerButtons}</div>}
            </div>

            <div className="dashbord-header-center">
                <div className="dashbord-header-info">
                    <span className="dashbord-header-label">Role:</span>
                    <span className="dashbord-header-value">
            {currentRole === 'SuperAdmin'
                ? 'Super Admin'
                : currentRole === 'Admin'
                    ? 'Admin'
                    : 'User'}
          </span>
                </div>
                <div className="dashbord-header-divider"></div>
                <div className="dashbord-header-info">
                    <span className="dashbord-header-label">Version:</span>
                    <span className="dashbord-header-value">{Version}</span>
                </div>
            </div>

            <div className="dashbord-header-right">
                {btnText && (
                    <button
                        className="dashbord-header-refresh-btn"
                        onClick={refresh}
                        title="Refresh Page"
                    >
                        <IoRefreshOutline size={20}/>
                        <span>{btnText}</span>
                    </button>
                )}
            </div>
        </div>
    )
}

export default DashboardHeader

