import React from 'react'
import './styles.css'

const Card = ({
                  title,
                  subtitle,
                  children,
                  actions,
                  loading = false,
                  className = '',
                  hoverable = true,
                  bordered = true,
                  size = 'default',
                  cover,
                  extra
              }) => {
    return (
        <div className={`card ${className} ${hoverable ? 'hoverable' : ''} ${bordered ? 'bordered' : ''} ${size}`}>
            {cover && (
                <div className="card-cover">
                    {cover}
                </div>
            )}

            <div className="card-header">
                <div className="card-title-section">
                    {title && <div className="card-title">{title}</div>}
                    {subtitle && <div className="card-subtitle">{subtitle}</div>}
                </div>
                {extra && (
                    <div className="card-extra">
                        {extra}
                    </div>
                )}
            </div>

            <div className="card-body">
                {loading ? (
                    <div className="card-loading">
                        <div className="loading-spinner"></div>
                        <span>Loading...</span>
                    </div>
                ) : (
                    children
                )}
            </div>

            {actions && (
                <div className="card-actions">
                    {actions}
                </div>
            )}
        </div>
    )
}

export default Card
