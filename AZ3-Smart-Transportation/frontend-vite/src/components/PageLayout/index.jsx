import React from 'react'
import './styles.css'

const PageLayout = ({
                        title,
                        subtitle,
                        children,
                        actions,
                        loading = false,
                        className = '',
                        showHeader = true
                    }) => {
    return (
        <div className={`page-layout ${className} ${loading ? 'loading' : ''}`}>
            {showHeader && (
                <div className="page-header">
                    <div className="page-header-content">
                        <div className="page-title-section">
                            <h1 className="page-title">{title}</h1>
                            {subtitle && <p className="page-subtitle">{subtitle}</p>}
                        </div>
                        {actions && (
                            <div className="page-actions">
                                {actions}
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className="page-content">
                {children}
            </div>
        </div>
    )
}

export default PageLayout
