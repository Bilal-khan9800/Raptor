import React, {useEffect, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {useNavigate} from 'react-router-dom'
import {Button, Input, Space, Spin, Table, Typography} from 'antd'
import {DeleteOutlined, DownloadOutlined, FileExcelOutlined, FileTextOutlined} from '@ant-design/icons'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './styles.css'

const {Title} = Typography

const SearchRequests = () => {
    const [logFiles, setLogFiles] = useState([])
    const [csvFiles, setCsvFiles] = useState([])
    const [loading, setLoading] = useState(false)
    const [searchTerm, setSearchTerm] = useState('')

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

    const fetchData = async () => {
        setLoading(true)
        try {
            const response = await axios.get(`/api/trip/log`)
            setLogFiles(response.data.logFiles || [])
            setCsvFiles(response.data.csvFiles || [])
        } catch (error) {
            setLogFiles([])
            setCsvFiles([])
            if (error.response?.status !== 404) {
                toast.error('Failed to fetch search requests')
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    useEffect(() => {
        fetchData()
    }, [])

    const handleDownload = async (fileName, e) => {
        e.preventDefault()
        try {
            const response = await axios.get(`/api/trip/log/download`, {
                params: {fileName},
                responseType: 'blob'
            })
            const url = window.URL.createObjectURL(new Blob([response.data]))
            const link = document.createElement('a')
            link.href = url
            link.setAttribute('download', fileName)
            document.body.appendChild(link)
            link.click()
            link.parentNode.removeChild(link)
            window.URL.revokeObjectURL(url)
            // toast.success('File downloaded successfully')
        } catch {
            // toast.error('Failed to download file')
        }
    }

    const handleDelete = async (fileName) => {
        try {
            await axios.delete(`/api/trip/log`, {
                params: {fileName}
            })
            toast.success('File deleted successfully')
            fetchData()
        } catch (error) {
            toast.error('Failed to delete file')
        }
    }

    const handleSearch = (value) => {
        setSearchTerm(value)
    }

    const filteredLogFiles = logFiles.filter(file =>
        file.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const filteredCsvFiles = csvFiles.filter(file =>
        file.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const logColumns = [
        {
            title: 'Log File Name',
            dataIndex: 'name',
            key: 'name',
            render: (_, record) => record
        },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, record) => (
                <Space>
                    <Button
                        type="primary"
                        icon={<DownloadOutlined/>}
                        onClick={(e) => handleDownload(record, e)}
                        size="small"
                    >
                        Download
                    </Button>
                    <Button
                        danger
                        icon={<DeleteOutlined/>}
                        onClick={() => handleDelete(record)}
                        size="small"
                    >
                        Delete
                    </Button>
                </Space>
            )
        }
    ]

    const csvColumns = [
        {
            title: 'CSV File Name',
            dataIndex: 'name',
            key: 'name',
            render: (_, record) => record
        },
        {
            title: 'Actions',
            key: 'actions',
            render: (_, record) => (
                <Space>
                    <Button
                        style={{backgroundColor: '#52c41a', borderColor: '#52c41a', color: '#fff'}}
                        icon={<DownloadOutlined/>}
                        onClick={(e) => handleDownload(record, e)}
                        size="small"
                    >
                        Download
                    </Button>
                    <Button
                        danger
                        icon={<DeleteOutlined/>}
                        onClick={() => handleDelete(record)}
                        size="small"
                    >
                        Delete
                    </Button>
                </Space>
            )
        }
    ]

    const logTableData = filteredLogFiles.map((file, index) => ({
        key: index,
        name: file
    }))

    const csvTableData = filteredCsvFiles.map((file, index) => ({
        key: index,
        name: file
    }))

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Search Requests - Trip Log & CSV Files"
                                 onClick={fetchData}/>
                <Spin spinning={loading}>
                    <div className="dashboard-content-container">
                        <div className="dashboard-content-header">
                            <Button
                                type="primary"
                                onClick={() => navigate('/newRequests')}
                                style={{marginRight: '10px'}}
                            >
                                New Search Request
                            </Button>
                            <div style={{marginTop: '10px', maxWidth: '300px'}}>
                                <Input.Search
                                    placeholder="Search files..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    onSearch={handleSearch}
                                    disabled={loading}
                                    allowClear
                                    onClear={() => setSearchTerm('')}
                                    enterButton="Search"
                                />
                            </div>
                        </div>

                        {/* Log Files Section */}
                        <div style={{marginTop: '16px'}}>
                            <Title level={5} style={{color: '#1890ff', marginBottom: 8}}>
                                <FileTextOutlined style={{marginRight: 6}}/> Log Files ({filteredLogFiles.length})
                            </Title>
                            <Table
                                columns={logColumns}
                                pagination={false}
                                scroll={{x: 1200, y: 250}}
                                rowClassName={(record, index) => (index % 2 === 0 ? 'row-even' : 'row-odd')}
                                dataSource={logTableData}
                                loading={loading}
                                size="small"
                            />
                        </div>

                        {/* CSV Files Section */}
                        <div style={{marginTop: '24px', marginBottom: '8px'}}>
                            <Title level={5} style={{color: '#52c41a', marginBottom: 8}}>
                                <FileExcelOutlined style={{marginRight: 6}}/> CSV Files ({filteredCsvFiles.length})
                            </Title>
                            <Table
                                columns={csvColumns}
                                pagination={false}
                                scroll={{x: 1200, y: 250}}
                                rowClassName={(record, index) => (index % 2 === 0 ? 'row-even' : 'row-odd')}
                                dataSource={csvTableData}
                                loading={loading}
                                size="small"
                            />
                        </div>
                    </div>
                </Spin>
            </div>
        </>
    )
}

export default SearchRequests
