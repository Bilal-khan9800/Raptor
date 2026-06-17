import React from 'react'
import {Table} from 'antd'

export default function NodesCountTable({
                                            retrievedAgencyNodesDisplay,
                                            totalAgencyCountDisplay,
                                            retrievedSystemNodesDisplay,
                                            totalSystemCountDisplay
                                        }) {
    const data = [
        {
            key: '1',
            type: 'Agency',
            retrieved: retrievedAgencyNodesDisplay,
            total: totalAgencyCountDisplay
        },
        {
            key: '2',
            type: 'System',
            retrieved: retrievedSystemNodesDisplay,
            total: totalSystemCountDisplay
        }
    ]

    const columns = [
        {
            title: '',
            dataIndex: 'type',
            key: 'type',
            align: 'left'
        },
        {
            title: 'Retrieved',
            dataIndex: 'retrieved',
            key: 'retrieved',
            align: 'center'
        },
        {
            title: 'Total',
            dataIndex: 'total',
            key: 'total',
            align: 'center'
        }
    ]

    return (
        <Table
            columns={columns}
            dataSource={data}
            pagination={false}
            bordered
            size="middle"
        />
    )
}

