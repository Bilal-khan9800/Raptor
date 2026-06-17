import React, {useEffect, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {useNavigate} from 'react-router-dom'
import {Button, Input, Modal, Pagination, Table} from 'antd'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './styles.css'

const SystemNodes = () => {
    const [nodes, setNodes] = useState([])
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [iDToMatch, setIDToMatch] = useState('')
    const [isChildModalVisible, setIsChildModalVisible] = useState(false)
    const [childAgencies, setChildAgencies] = useState([])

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

    const GetPagination = async (searchId = iDToMatch) => {
        try {
            const params = {}
            if (searchId) {
                params.systemNodeIdToSearch = searchId
            }
            const response = await axios.get(`/api/node/system/pagecount`, {params})
            setTotalPage(response.data.nodesCount)
        } catch (error) {
            if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Error fetching Page Count')
            }
        }
    }

    const fetchData = async (pageNumber = currpage, searchId = iDToMatch) => {
        try {
            const params = {pageNumber}
            if (searchId) {
                params.idToSearch = searchId
            }
            const response = await axios.get(`/api/node/system`, {params})
            if (response.status === 200) {
                setNodes(response.data.nodes)
            }
        } catch (error) {
            if (error.response?.status === 403 && error.response?.data === 'Access denied') {
                toast.error('Access denied')
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Failed to fetch system nodes')
            }
        }
    }

    const fetchSearchedData = async () => {
        try {
            const response = await axios.get(`/api/node/list/system/id`, {
                params: {
                    pageNumber: currpage,
                    systemNodeIdToSearch: iDToMatch
                }
            })
            if (response.status === 200) {
                setNodes(response.data.nodes)
            }
        } catch (error) {
            if (error.response?.status === 403 && error.response?.data === 'Access denied') {
                toast.error('Access denied')
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Failed To Fetch Data')
            }
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    useEffect(() => {
        GetPagination()
        if (iDToMatch) {
            fetchSearchedData()
        } else {
            fetchData()
        }
    }, [iDToMatch, currpage])

    const onSearch = () => {
        setCurrentPage(1)
        GetPagination(iDToMatch).then(() => {
            if (iDToMatch) {
                fetchSearchedData()
            } else {
                fetchData(1, '')
            }
        })
    }

    const handlePageChange = (page) => {
        setCurrentPage(page)
    }

    const handleShowModal = (record) => {
        setChildAgencies(record.childAgencyNodes || [])
        setIsChildModalVisible(true)
    }

    const handleCloseModal = () => {
        setIsChildModalVisible(false)
        setChildAgencies([])
    }

    const columns = [
        {
            title: 'System Node ID',
            dataIndex: 'systemNodeId',
            key: 'systemNodeId',
            render: (text, record) => {
                const isInactive = record.isOutOfService === 0
                return (
                    <div style={{display: 'flex', alignItems: 'center'}}>
                        {isInactive && (
                            <span
                                style={{
                                    display: 'inline-block',
                                    width: '7px',
                                    height: '7px',
                                    backgroundColor: 'red',
                                    borderRadius: '50%',
                                    marginLeft: '20px'
                                }}
                            />
                        )}
                        <span className="ml-10">{text}</span>
                    </div>
                )
            }
        },
        {
            title: 'Longitude',
            dataIndex: 'longitude',
            key: 'longitude'
        },
        {
            title: 'Latitude',
            dataIndex: 'latitude',
            key: 'latitude'
        },
        {
            title: 'Show Child Agencies',
            key: 'showChildAgencies',
            render: (_, record) => (
                <Button type="primary" onClick={() => handleShowModal(record)}>
                    Show Child Agencies
                </Button>
            )
        }
    ]

    const childColumns = [
        {
            title: 'Agency Node ID',
            dataIndex: 'agencyNodeId',
            key: 'agencyNodeId'
        },
        {
            title: 'Agency Node Name',
            dataIndex: 'agencyNodeName',
            key: 'agencyNodeName'
        },
        {
            title: 'Latitude',
            dataIndex: 'latitude',
            key: 'latitude'
        },
        {
            title: 'Longitude',
            dataIndex: 'longitude',
            key: 'longitude'
        },
        {
            title: 'Agency Node Type',
            dataIndex: 'agencyNodeType',
            key: 'agencyNodeType'
        },
        {
            title: 'Agency Account ID',
            dataIndex: 'agencyAccountId',
            key: 'agencyAccountId'
        }
    ]

    return (
        <>
            <div className="dashboard-content h-[95vh] !overflow-hidden">
                <DashboardHeader btnText="Refresh" pageTitle="System Nodes Table"/>
                <div className="dashboard-content-container">
                    <div className="p-5 pt-0 flex flex-col gap-4 mt-4">

                        {/* 🔍 Clean Search Box */}
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'flex-start',
                                marginBottom: '20px'
                            }}
                        >
                            <Input
                                placeholder="Search by System Node ID"
                                value={iDToMatch}
                                onChange={(e) => setIDToMatch(e.target.value)}
                                style={{
                                    width: '320px',
                                    padding: '8px 12px',
                                    borderRadius: '8px 0 0 8px',
                                    border: '1px solid #d9d9d9',
                                    outline: 'none',
                                    fontSize: '15px',
                                    transition: 'border-color 0.2s ease',
                                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                                }}
                                onPressEnter={onSearch}
                            />
                            <Button
                                type="primary"
                                onClick={onSearch}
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
                                    transition: 'all 0.3s ease',
                                }}
                            >
                                Search
                            </Button>
                        </div>

                        <Table
                            columns={columns}
                            dataSource={nodes}
                            rowKey="systemNodeId"
                            pagination={false}
                            scroll={{x: 'max-content', y: 350}}
                            bordered
                            rowClassName={(record, index) =>
                                index % 2 === 0 ? 'table-row-light' : 'table-row-dark'
                            }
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
                        />
                    </div>

                    <Modal
                        title="Child Agency Nodes"
                        open={isChildModalVisible}
                        onCancel={handleCloseModal}
                        footer={null}
                        width={800}
                    >
                        <Table
                            columns={childColumns}
                            dataSource={childAgencies}
                            rowKey="agencyNodeId"
                            pagination={false}
                            bordered
                        />
                    </Modal>
                </div>
            </div>
        </>
    )
}

export default SystemNodes
