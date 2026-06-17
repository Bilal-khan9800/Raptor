import React, {useEffect, useRef, useState} from 'react'
import {Checkbox, Switch, Table} from 'antd'
import './styles.css'

const DynamicMapKey = ({
                           data, // Now data is the agencies object
                           checkedAgencies,
                           setCheckedAgencies
                       }) => {
    const [switchStates, setSwitchStates] = useState({})
    const isInitialMount = useRef(true)

    useEffect(() => {
        if (data) {
            const allAgencyAccountIds = Object.keys(data)

            if (isInitialMount.current) {
                // Initialize switch states based on checkedAgencies prop
                const initialSwitchStates = allAgencyAccountIds.reduce((acc, key) => {
                    acc[key] = checkedAgencies.includes(key)
                    return acc
                }, {})
                setSwitchStates(initialSwitchStates)
                isInitialMount.current = false
            } else {
                // Handle any new agencies added dynamically
                const newAgencies = allAgencyAccountIds.filter(
                    id => !(id in switchStates)
                )
                if (newAgencies.length > 0) {
                    setSwitchStates(prevSwitchStates => {
                        const newSwitchStates = {...prevSwitchStates}
                        newAgencies.forEach(key => {
                            newSwitchStates[key] = false // Set new agencies to OFF
                        })
                        return newSwitchStates
                    })
                }
            }
        }
    }, [data])

    const handleCheckboxChange = agencyAccountId => {
        if (checkedAgencies.includes(agencyAccountId)) {
            // Turn OFF: Remove from checkedAgencies
            const updatedAgencies = checkedAgencies.filter(
                id => id !== agencyAccountId
            )
            setCheckedAgencies(updatedAgencies)
            setSwitchStates(prevSwitchStates => ({
                ...prevSwitchStates,
                [agencyAccountId]: false
            }))
        } else {
            // Turn ON: Add to checkedAgencies
            setCheckedAgencies(prevChecked => [...prevChecked, agencyAccountId])
            setSwitchStates(prevSwitchStates => ({
                ...prevSwitchStates,
                [agencyAccountId]: true
            }))
        }
    }

    const handleSelectAll = checked => {
        if (checked) {
            const allAgencyIds = Object.keys(data)
            setCheckedAgencies(allAgencyIds)
            setSwitchStates(
                allAgencyIds.reduce((acc, key) => {
                    acc[key] = true
                    return acc
                }, {})
            )
        } else {
            setCheckedAgencies([])
            setSwitchStates(
                Object.keys(data).reduce((acc, key) => {
                    acc[key] = false
                    return acc
                }, {})
            )
        }
    }

    const tableData = Object.entries(data).map(
        ([agencyAccountId, color], index) => ({
            key: index,
            agencyAccountId,
            color
        })
    )

    const columns = [
        {
            title: (
                <Checkbox
                    checked={checkedAgencies.length === Object.keys(data).length}
                    indeterminate={
                        checkedAgencies.length > 0 &&
                        checkedAgencies.length < Object.keys(data).length
                    }
                    onChange={e => handleSelectAll(e.target.checked)}
                />
            ),
            dataIndex: 'color',
            key: 'color',
            width: 50,
            render: color => (
                <span className='color-box' style={{backgroundColor: color}}></span>
            )
        },
        {
            title: 'Agency Account ID',
            dataIndex: 'agencyAccountId',
            key: 'agencyAccountId',
            width: 110
        },
        {
            title: 'Map Visibility',
            key: 'checkbox',
            width: 110,
            render: (_, record) => (
                <Switch
                    checked={checkedAgencies.includes(record.agencyAccountId)}
                    onChange={() => handleCheckboxChange(record.agencyAccountId)}
                    checkedChildren='On'
                    unCheckedChildren='Off'
                    size="small"
                />
            )
        }
    ]

    return (
        <div className='map-key-container'>
            <h3>Dynamic Map Key</h3>
            <Table
                dataSource={tableData}
                columns={columns}
                pagination={false}
                scroll={{x: 270, y: 200}}
                bordered
                size="small"
            />
        </div>
    )
}

export default DynamicMapKey
