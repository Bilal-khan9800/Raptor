import React, {useEffect, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {useNavigate} from 'react-router-dom'
import {Button, Checkbox, Dropdown, Input, Modal, Pagination, Spin, Switch, Table} from 'antd'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'

function DisplayNodesTable() {
    const [nodes, setNodes] = useState([])
    const [currentPage, setCurrentPage] = useState(1)
    const [totalPageCount, setTotalPageCount] = useState(1)
    const [loading, setLoading] = useState(false)
    const [listOutOfServiceNodes, setListOutOfServiceNodes] = useState(() => {
        const saved = localStorage.getItem('listOutOfServiceNodes')
        return saved !== null ? JSON.parse(saved) : false
    })
    const [isAnyProcessRunning, setIsAnyProcessRunning] = useState(false)
    const [agencyNodeId, setAgencyNodeId] = useState('')
    const [isSelectTemplateModalVisible, setIsSelectTemplateModalVisible] = useState(false)
    const [nodeTemplates, setNodeTemplates] = useState([])
    const [selectedTemplateId, setSelectedTemplateId] = useState(null)
    const [selectedNodeForTemplate, setSelectedNodeForTemplate] = useState(null)

    const navigate = useNavigate()

    const CheckLogin = async () => {
        try {
            const response = await axios.get(`/api/session/isauthenticated`)
            if (response.status === 200) {
                const alreadyLoggedIn = response.data.isAuthenticated
                if (!alreadyLoggedIn) {
                    toast.error('You are not logged in')
                    navigate('/')
                }
            }
        } catch (error) {
            if (error.response?.status === 422 || error.response?.status === 403) {
                navigate('/')
            }
            toast.error('Server Error: ' + error.message)
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    const GetPagination = async (searchId = agencyNodeId) => {
        try {
            const params = {listOutOfServiceNodes}
            if (searchId) {
                params.idToSearch = searchId
            }
            const response = await axios.get(`/api/node/agency/pagecount`, {params})
            setTotalPageCount(response.data.nodesCount)
        } catch (error) {
            if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Error fetching Page Count')
            }
        }
    }

    const fetchData = async (pageNumber = currentPage, searchId = agencyNodeId) => {
        setLoading(true)
        try {
            const params = {pageNumber, listOutOfServiceNodes}
            if (searchId) {
                params.idToSearch = searchId
            }
            const response = await axios.get(`/api/node/agency`, {params})
            if (response.status === 200) {
                setNodes(response?.data?.nodes || [])
            }
        } catch (error) {
            setNodes([])
            if (error.response?.status === 403 && error.response?.data === 'Access denied') {
                toast.error('Access denied')
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else if (error.response?.status !== 404) {
                toast.error('Failed to fetch agency nodes')
            }
        } finally {
            setLoading(false)
        }
    }

    const fetchSearchedData = async () => {
        setLoading(true)
        try {
            const response = await axios.get(`/api/node/agency`, {
                params: {
                    pageNumber: currentPage,
                    idToSearch: agencyNodeId,
                    listOutOfServiceNodes
                }
            })
            if (response.status === 200) {
                setNodes(response?.data?.nodes || [])
            }
        } catch (error) {
            setNodes([])
            if (error.response?.status === 403 && error.response?.data === 'Access denied') {
                toast.error('Access denied')
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else if (error.response?.status !== 404) {
                toast.error('Failed to fetch data')
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        GetPagination()
        if (agencyNodeId) {
            fetchSearchedData()
        } else {
            fetchData()
        }
    }, [agencyNodeId, currentPage, listOutOfServiceNodes])

    useEffect(() => {
        const checkProcesses = () => {
            const is511Running = localStorage.getItem('isProcessRunning') === 'true'
            const isGraphSyncRunning = localStorage.getItem('isGraphProcessRunning') === 'true'
            const isBackupRunning = localStorage.getItem('isBackupProcessRunning') === 'true'
            const isRestoreRunning = localStorage.getItem('isRestoreProcessRunning') === 'true'
            setIsAnyProcessRunning(is511Running || isGraphSyncRunning || isBackupRunning || isRestoreRunning)
        }

        checkProcesses()
        const interval = setInterval(checkProcesses, 1000)
        return () => clearInterval(interval)
    }, [])

    const handleShowTrips = (nodeId) => {
        navigate(`/displayRoutesList?nodeId=${nodeId}`)
    }

    const handleShowOnMap = (agencyAccountId, agencyNodeId, longitude, latitude) => {
        navigate(`/displayMapRoutes?agencyAccountId=${agencyAccountId}&agencyNodeId=${agencyNodeId}&longitude=${longitude}&latitude=${latitude}`)
    }

    const handleShowSelectTemplate = (nodeId, currentTemplateId) => {
        setSelectedNodeForTemplate(nodeId)
        setSelectedTemplateId(currentTemplateId)
        setIsSelectTemplateModalVisible(true)
        fetchNodeTemplates()
    }

    const fetchNodeTemplates = async () => {
        try {
            const response = await axios.get(`/api/nodeTemplate`)
            setNodeTemplates(response.data.nodeTemplates || [])
        } catch (error) {
            toast.error('Failed to fetch node templates')
        }
    }

    const handleToggleService = async (record) => {
        try {
            await axios.patch(`/api/node/agency/${record.id}`, {
                isOutOfService: !record.isOutOfService
            })
            toast.success(`Node ${record.isOutOfService ? 'activated' : 'deactivated'} successfully`)
            fetchData(currentPage, agencyNodeId)
        } catch (error) {
            toast.error('Failed to update node service status')
        }
    }

    const handleApplyTemplate = async () => {
        if (!selectedTemplateId) {
            toast.error('Please select a template')
            return
        }
        try {
            await axios.patch(`/api/node/agency/nodeTemplate/${selectedNodeForTemplate}`, {
                nodeTemplateId: selectedTemplateId
            })
            toast.success('Template applied successfully')
            setIsSelectTemplateModalVisible(false)
            setSelectedTemplateId(null)
            setSelectedNodeForTemplate(null)
            fetchData(currentPage, agencyNodeId)
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to apply template')
        }
    }

    const onSearch = () => {
        setCurrentPage(1)
        GetPagination(agencyNodeId).then(() => {
            fetchSearchedData()
        })
    }

    const handlePageChange = (page) => {
        setCurrentPage(page)
    }

    const columns = [
        {
            title: 'Agency Account ID',
            dataIndex: 'agencyAccountId',
            key: 'agencyAccountId',
            render: (text, record) => (
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                    {text}
                    {record.agencyAccount?.agencyLogo && (
                        <img
                            src={record.agencyAccount.agencyLogo}
                            alt={`${text} logo`}
                            style={{height: 32, width: 'auto', marginLeft: 8}}
                        />
                    )}
                </div>
            )
        },
        {
            title: 'AZ3 Node Id',
            dataIndex: 'id',
            key: 'az3NodeId'
        },
        {
            title: 'Agency Node Id',
            dataIndex: 'agencyNodeId',
            key: 'agencyNodeId'
        },
        {
            title: 'Node Type',
            dataIndex: 'agencyNodeType',
            key: 'agencyNodeType'
        },
        {
            title: 'Agency Node Name',
            dataIndex: 'agencyNodeName',
            key: 'agencyNodeName'
        },
        {
            title: 'Node Description',
            dataIndex: 'description',
            key: 'description'
        },
        {
            title: 'Zone',
            dataIndex: 'zoneId',
            key: 'zoneId'
        },
        {
            title: 'Template Description',
            dataIndex: 'nodeTemplateDescription',
            key: 'nodeTemplateDescription',
            render: (text, record) => (
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                    {record.nodeTemplate?.description}
                </div>
            )
        },
        {
            title: 'Actions',
            key: 'actions',
            render: (text, record) => {
                const allowedTypes = ['STOP(AZ3)', 'STOP(AGENCY)', 'PLATFORM']
                const isAllowed = allowedTypes.includes(record.agencyNodeType)
                const menuItems = []

                if (isAllowed) {
                    menuItems.push({
                        key: 'seeTrips',
                        label: 'See Agency Trips',
                        onClick: () => handleShowTrips(record.id)
                    })
                }

                menuItems.push({
                    key: 'showMap',
                    label: 'Show on Map',
                    onClick: () =>
                        handleShowOnMap(
                            record.agencyAccountId,
                            record.agencyNodeId,
                            record.longitude,
                            record.latitude
                        )
                })

                menuItems.push({
                    key: 'selectTemplate',
                    label: 'Select Template',
                    onClick: () => handleShowSelectTemplate(record.id, record.nodeTemplateId)
                })

                menuItems.push({type: 'divider'})

                menuItems.push({
                    key: 'toggleService',
                    label: (
                        <div style={{display: 'flex', alignItems: 'center'}}>
                            <Switch
                                size="small"
                                checked={!record.isOutOfService}
                                disabled={isAnyProcessRunning}
                                style={{marginRight: 8}}
                            />
                            <span>{record.isOutOfService ? 'Out of Service' : 'In Service'}</span>
                        </div>
                    ),
                    onClick: () => handleToggleService(record),
                    disabled: isAnyProcessRunning
                })

                return (
                    <Dropdown menu={{items: menuItems}} trigger={['click']}>
                        <Button>Actions</Button>
                    </Dropdown>
                )
            }
        }
    ]

    return (
        <>
            <div className="dashboard-content h-[95vh] !overflow-hidden">
                <DashboardHeader btnText="Refresh" pageTitle="Agency Nodes Table"/>
                <Spin spinning={loading}>
                    <div className="dashboard-content-container">
                        <div className="dashboard-content-header flex justify-between items-center">
                            <Checkbox
                                checked={listOutOfServiceNodes}
                                onChange={(e) => {
                                    const val = e.target.checked
                                    setListOutOfServiceNodes(val)
                                    localStorage.setItem('listOutOfServiceNodes', JSON.stringify(val))
                                    setCurrentPage(1)
                                }}
                            >
                                List Out of Service Agency Nodes
                            </Checkbox>
                        </div>

                        <div className="mt-4 p-5 pt-0 flex flex-col gap-4">
                            <div className="flex gap-4 w-[20%]">
                                <Input.Search
                                    placeholder="Search by Agency/AZ3 Node Id"
                                    value={agencyNodeId}
                                    onChange={(e) => setAgencyNodeId(e.target.value)}
                                    onSearch={onSearch}
                                    allowClear
                                    onClear={() => {
                                        setAgencyNodeId('')
                                        setCurrentPage(1)
                                        GetPagination('').then(() => {
                                            fetchData(1, '')
                                        })
                                    }}
                                    enterButton="Search"
                                />
                            </div>

                            <Table
                                columns={columns}
                                dataSource={nodes}
                                rowKey="agencyNodeId"
                                pagination={false}
                                scroll={{x: 1600, y: 350}}
                                bordered
                                rowClassName={(record, index) =>
                                    index % 2 === 0 ? 'table-row-light' : 'table-row-dark'
                                }
                                loading={loading}
                            />
                        </div>

                        <div className="pagination-container">
                            <Pagination
                                current={currentPage}
                                total={totalPageCount}
                                pageSize={10}
                                showQuickJumper
                                showSizeChanger={false}
                                onChange={handlePageChange}
                                disabled={loading}
                            />
                        </div>
                    </div>
                </Spin>
            </div>

            <Modal
                title="Select Node Template"
                open={isSelectTemplateModalVisible}
                onCancel={() => setIsSelectTemplateModalVisible(false)}
                onOk={handleApplyTemplate}
                okText="Apply"
                cancelText="Cancel"
            >
                <div>
                    <label>Select a template:</label>
                    <select
                        value={selectedTemplateId || ''}
                        onChange={(e) => setSelectedTemplateId(e.target.value)}
                        style={{width: '100%', padding: '8px', marginTop: '8px'}}
                    >
                        <option value="">-- Select Template --</option>
                        {nodeTemplates.map((template) => (
                            <option key={template.nodeTemplateId} value={template.nodeTemplateId}>
                                {template.description}
                            </option>
                        ))}
                    </select>
                </div>
            </Modal>
        </>
    )
}

export default DisplayNodesTable
