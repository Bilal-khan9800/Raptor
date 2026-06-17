import React, {useEffect, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {useNavigate} from 'react-router-dom'
import {Button, Dropdown, Input, Modal, Pagination, Spin, Table} from 'antd'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './styles.css'

const NodeTemplate = () => {
    const [templatesData, setTemplatesData] = useState([])
    const [loading, setLoading] = useState(false)
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [searchTerm, setSearchTerm] = useState('')
    const [selectedTemplate, setSelectedTemplate] = useState(null)
    const [isDetailsModalVisible, setIsDetailsModalVisible] = useState(false)
    const [isEditModalVisible, setIsEditModalVisible] = useState(false)
    const [nodeTemplateToBeUpdated, setNodeTemplateToBeUpdated] = useState({
        nodeTemplateId: '',
        description: '',
        driverTransitTime: '',
        riderTransitTime: '',
        priority: ''
    })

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

    const GetPagination = async () => {
        try {
            const response = await axios.get(`/api/nodeTemplate/pagecount`)
            setTotalPage(response.data.nodeTemplatesCount || 0)
        } catch (error) {
            // Silently fail for pagination count
        }
    }

    const fetchData = async () => {
        setLoading(true)
        try {
            const response = await axios.get(`/api/nodeTemplate`, {
                params: {
                    pageNumber: currpage
                }
            })
            setTemplatesData(response.data.nodeTemplates || [])
        } catch (error) {
            setTemplatesData([])
            if (error.response?.status !== 404) {
                toast.error('Failed to fetch node templates')
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    useEffect(() => {
        GetPagination()
        fetchData()
    }, [currpage, searchTerm])

    const handleSearch = () => {
        setCurrentPage(1)
        GetPagination().then(() => {
            fetchData()
        })
    }

    const handlePageChange = (page) => {
        setCurrentPage(page)
    }

    const handleViewDetails = (record) => {
        setSelectedTemplate(record)
        setIsDetailsModalVisible(true)
    }

    const handleEditTemplate = (record) => {
        setNodeTemplateToBeUpdated({
            nodeTemplateId: record.nodeTemplateId,
            description: record.description,
            driverTransitTime: record.driverTransitTime,
            riderTransitTime: record.riderTransitTime,
            priority: record.priority
        })
        setIsEditModalVisible(true)
    }

    const handleEditNodeTemplate = async () => {
        try {
            const response = await axios.patch(
                `/api/nodeTemplate/${nodeTemplateToBeUpdated.nodeTemplateId}`,
                {
                    driverTransitTime: nodeTemplateToBeUpdated.driverTransitTime,
                    riderTransitTime: nodeTemplateToBeUpdated.riderTransitTime,
                    priority: nodeTemplateToBeUpdated.priority,
                    description: nodeTemplateToBeUpdated.description
                }
            )
            if (response.status === 200) {
                toast.success('Node Template updated successfully')
                setIsEditModalVisible(false)
                setNodeTemplateToBeUpdated({
                    nodeTemplateId: '',
                    description: '',
                    driverTransitTime: '',
                    riderTransitTime: '',
                    priority: ''
                })
                fetchData()
            }
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to update node template')
        }
    }

    const handleDeleteTemplate = async (id) => {
        try {
            const response = await axios.delete(`/api/nodeTemplate/${id}`)
            if (response.status === 200) {
                toast.success('Node Template deleted successfully')
                fetchData()
            }
        } catch (error) {
            if (error.response?.status === 403) {
                toast.error('Only Super Admin can perform this operation')
            } else {
                toast.error(error.response?.data?.message || 'Failed to delete node template')
            }
        }
    }

    const handleCancel = () => {
        setIsDetailsModalVisible(false)
        setIsEditModalVisible(false)
    }

    const columns = [
        {
            title: 'Template ID',
            dataIndex: 'nodeTemplateId',
            key: 'nodeTemplateId'
        },
        {
            title: 'Description',
            dataIndex: 'description',
            key: 'description'
        },
        {
            title: 'Driver Transit Time',
            dataIndex: 'driverTransitTime',
            key: 'driverTransitTime'
        },
        {
            title: 'Rider Transit Time',
            dataIndex: 'riderTransitTime',
            key: 'riderTransitTime'
        },
        {
            title: 'Priority',
            dataIndex: 'priority',
            key: 'priority'
        },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, record) => {
                const items = [
                    {
                        key: 'editTemplate',
                        label: 'Edit Template',
                        onClick: () => handleEditTemplate(record)
                    }
                ]

                if (record.nodeTemplateId !== 1) {
                    items.push({
                        key: 'deleteTemplate',
                        label: 'Delete Template',
                        onClick: () => handleDeleteTemplate(record.nodeTemplateId)
                    })
                }

                return (
                    <Dropdown menu={{items}}>
                        <Button>Actions</Button>
                    </Dropdown>
                )
            }
        }
    ]

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Node Templates"/>
                <Spin spinning={loading}>
                    <div className="dashboard-content-container">
                        <div className="dashboard-content-header">
                            {/* ✅ Clean modern search box */}
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-start',
                                    marginTop: '10px',
                                    marginBottom: '10px'
                                }}
                            >
                                <Input
                                    placeholder="Search templates..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    style={{
                                        width: '320px',
                                        padding: '8px 12px',
                                        borderRadius: '8px 0 0 8px',
                                        border: '1px solid #d9d9d9',
                                        outline: 'none',
                                        fontSize: '15px',
                                        transition: 'border-color 0.2s ease',
                                        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)'
                                    }}
                                    onPressEnter={handleSearch}
                                    disabled={loading}
                                />
                                <Button
                                    type="primary"
                                    onClick={handleSearch}
                                    style={{
                                        borderRadius: '0 8px 8px 0',
                                        height: '40px',
                                        padding: '0 18px',
                                        backgroundColor: '#1677ff',
                                        borderColor: '#1677ff',
                                        color: 'white',
                                        fontWeight: '500',
                                        fontSize: '15px',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s ease'
                                    }}
                                >
                                    Search
                                </Button>
                            </div>
                        </div>

                        <div style={{height: '74vh', marginTop: '20px', marginBottom: '8px'}}>
                            <Table
                                columns={columns}
                                pagination={false}
                                scroll={{x: 'max-content', y: 470}}
                                rowClassName={(record, index) => (index % 2 === 0 ? 'row-even' : 'row-odd')}
                                dataSource={templatesData}
                                loading={loading}
                                size="small"
                            />
                        </div>

                        <div className="pagination-container">
                            <Pagination
                                current={currpage}
                                total={totpage}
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
                title="Node Template Details"
                open={isDetailsModalVisible}
                onCancel={handleCancel}
                footer={null}
                width={600}
            >
                {selectedTemplate && (
                    <div>
                        <p><strong>Template ID:</strong> {selectedTemplate.nodeTemplateId}</p>
                        <p><strong>Description:</strong> {selectedTemplate.description}</p>
                        <p><strong>Driver Transit Time:</strong> {selectedTemplate.driverTransitTime}</p>
                        <p><strong>Rider Transit Time:</strong> {selectedTemplate.riderTransitTime}</p>
                        <p><strong>Priority:</strong> {selectedTemplate.priority}</p>
                    </div>
                )}
            </Modal>

            <Modal
                title="Edit Node Template"
                open={isEditModalVisible}
                onCancel={handleCancel}
                onOk={handleEditNodeTemplate}
                okText="Update"
                cancelText="Cancel"
                width={600}
            >
                <div style={{display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px'}}>
                    <div>
                        <label style={{fontWeight: 'bold', marginBottom: '8px', display: 'block'}}>Description</label>
                        <Input
                            placeholder="Description"
                            value={nodeTemplateToBeUpdated.description}
                            onChange={(e) =>
                                setNodeTemplateToBeUpdated({
                                    ...nodeTemplateToBeUpdated,
                                    description: e.target.value
                                })
                            }
                        />
                    </div>
                    <div>
                        <label style={{fontWeight: 'bold', marginBottom: '8px', display: 'block'}}>Driver Transit
                            Time</label>
                        <Input
                            placeholder="Driver Transit Time"
                            value={nodeTemplateToBeUpdated.driverTransitTime}
                            onChange={(e) =>
                                setNodeTemplateToBeUpdated({
                                    ...nodeTemplateToBeUpdated,
                                    driverTransitTime: e.target.value
                                })
                            }
                        />
                    </div>
                    <div>
                        <label style={{fontWeight: 'bold', marginBottom: '8px', display: 'block'}}>Rider Transit
                            Time</label>
                        <Input
                            placeholder="Rider Transit Time"
                            value={nodeTemplateToBeUpdated.riderTransitTime}
                            onChange={(e) =>
                                setNodeTemplateToBeUpdated({
                                    ...nodeTemplateToBeUpdated,
                                    riderTransitTime: e.target.value
                                })
                            }
                        />
                    </div>
                    <div>
                        <label style={{fontWeight: 'bold', marginBottom: '8px', display: 'block'}}>Priority</label>
                        <Input
                            placeholder="Priority"
                            value={nodeTemplateToBeUpdated.priority}
                            onChange={(e) =>
                                setNodeTemplateToBeUpdated({
                                    ...nodeTemplateToBeUpdated,
                                    priority: e.target.value
                                })
                            }
                        />
                    </div>
                </div>
            </Modal>
        </>
    )
}

export default NodeTemplate
