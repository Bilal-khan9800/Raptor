import React from 'react'
import './styles.css'

const Table = ({
                   columns = [],
                   data = [],
                   loading = false,
                   pagination = false,
                   onRowClick,
                   className = '',
                   emptyText = 'No data available',
                   showHeader = true,
                   striped = true,
                   hoverable = true
               }) => {
    const handleRowClick = (record, index) => {
        if (onRowClick) {
            onRowClick(record, index)
        }
    }

    return (
        <div className={`table-container ${className} ${loading ? 'loading' : ''}`}>
            {showHeader && (
                <div className="table-header">
                    <div className="table-header-content">
                        {columns.map((column, index) => (
                            <div key={index} className="table-header-cell">
                                {column.title}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="table-body">
                {loading ? (
                    <div className="table-loading">
                        <div className="loading-spinner"></div>
                        <span>Loading...</span>
                    </div>
                ) : data.length === 0 ? (
                    <div className="table-empty">
                        <div className="table-empty-icon">📊</div>
                        <div className="table-empty-text">{emptyText}</div>
                    </div>
                ) : (
                    data.map((record, rowIndex) => (
                        <div
                            key={rowIndex}
                            className={`table-row ${striped && rowIndex % 2 === 1 ? 'striped' : ''} ${hoverable ? 'hoverable' : ''}`}
                            onClick={() => handleRowClick(record, rowIndex)}
                        >
                            {columns.map((column, colIndex) => (
                                <div key={colIndex} className="table-cell">
                                    {column.render ? column.render(record[column.dataIndex], record, rowIndex) : record[column.dataIndex]}
                                </div>
                            ))}
                        </div>
                    ))
                )}
            </div>
        </div>
    )
}

export default Table
