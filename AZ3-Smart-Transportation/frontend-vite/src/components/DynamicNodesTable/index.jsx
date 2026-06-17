import React, {useState} from 'react'
import {Checkbox, Switch, Table} from 'antd'
import './styles.css'

export default function DynamicNodesTable({
                                              activeNodeTypes,
                                              setActiveNodeTypes,
                                              showHubNodes,
                                              setShowHubNodes
                                          }) {
    const nodeTypeData = [
        {
            key: '1',
            nodeType: 'PLATFORM',
            identifier: <span className='icon filled-triangle'></span>,
            defaultVisibility: true
        },
        {
            key: '2',
            nodeType: 'STOP(AGENCY)',
            identifier: <span className='icon filled-circle'></span>,
            defaultVisibility: true
        },
        {
            key: '3',
            nodeType: 'STATION',
            identifier: <span className='icon filled-pentagon'></span>,
            defaultVisibility: false
        },
        {
            key: '4',
            nodeType: 'SYSTEM_NODE',
            identifier: <span className="icon filled-diamond"></span>,
            defaultVisibility: false,
        },
        {
            key: '5',
            nodeType: 'STOP(AZ3)',
            identifier: <span className='icon filled-square'></span>,
            defaultVisibility: true
        }
    ]

    const [data, setData] = useState(
        nodeTypeData.map(type => ({
            ...type,
            mapVisibility: activeNodeTypes.includes(type.nodeType)
        }))
    )

    const [internalShowHubNodes, setInternalShowHubNodes] = useState(false)

    const isControlledHubToggle = typeof setShowHubNodes === 'function'
    const effectiveShowHubNodes = isControlledHubToggle
        ? !!showHubNodes
        : internalShowHubNodes

    const handleToggleHubNodes = checked => {
        if (isControlledHubToggle) {
            setShowHubNodes(checked)
        } else {
            setInternalShowHubNodes(checked)
        }
    }

    const handleVisibilityChange = (key, checked) => {
        setData(prevData =>
            prevData.map(row =>
                row.key === key ? {...row, mapVisibility: checked} : row
            )
        )
        const updatedActiveTypes = checked
            ? [...activeNodeTypes, nodeTypeData[key - 1].nodeType]
            : activeNodeTypes.filter(type => type !== nodeTypeData[key - 1].nodeType)

        setActiveNodeTypes(updatedActiveTypes)
    }

    const handleSelectAll = checked => {
        setData(prevData =>
            prevData.map(row => ({...row, mapVisibility: checked}))
        )
        const updatedActiveTypes = checked
            ? nodeTypeData.map(type => type.nodeType)
            : []
        setActiveNodeTypes(updatedActiveTypes)
    }

    const columns = [
        {
            title: (
                <Checkbox
                    checked={data.every(row => row.mapVisibility)}
                    indeterminate={
                        data.some(row => row.mapVisibility) &&
                        !data.every(row => row.mapVisibility)
                    }
                    onChange={e => handleSelectAll(e.target.checked)}
                />
            ),
            dataIndex: 'nodeType',
            key: 'nodeType',
            width: 100
        },
        {
            title: 'Identifier',
            dataIndex: 'identifier',
            key: 'identifier',
            width: 70
        },
        {
            title: 'Map Visibility',
            key: 'mapVisibility',
            width: 110,
            render: (_, record) => (
                <Switch
                    checked={record.mapVisibility}
                    onChange={checked => handleVisibilityChange(record.key, checked)}
                    checkedChildren='On'
                    unCheckedChildren='Off'
                    size="small"
                />
            )
        }
    ]

    return (
        <div className='nodes-table-container'>
            <div className='nodes-table-header'>
                <h3>Nodes Table</h3>
                <Checkbox
                    checked={effectiveShowHubNodes}
                    onChange={e => handleToggleHubNodes(e.target.checked)}
                >
                    Show Hub Nodes
                </Checkbox>
            </div>
            <Table
                dataSource={data}
                scroll={{x: 280}}
                columns={columns}
                pagination={false}
                bordered
                size="small"
            />
        </div>
    )
}
