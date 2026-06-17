import React, {useEffect, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Button, Pagination, Popconfirm, Table, Tag} from 'antd'
import {DeleteOutlined} from '@ant-design/icons'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import axios from '../../utils/axios'
import DashboardHeader from '../../components/DashboardHeader'
import './styles.css'

const RESEND_COOLDOWN_MINUTES = 6

function OTP() {
    const [otpData, setOtpData] = useState([])
    const [otpCount, setOtpCount] = useState(0)
    const [currentPage, setCurrentPage] = useState(1)
    const [loading, setLoading] = useState(false)
    const navigate = useNavigate()

    const CheckLogin = async () => {
        try {
            const response = await axios.get(`/api/session/isauthenticated`)
            if (response.status === 200) {
                const alreadyLoggedIn = response.data.isAuthenticated
                if (!alreadyLoggedIn) {
                    navigate('/')
                }
            }
        } catch (error) {
            if (error.response?.status === 422 || error.response?.status === 403) {
                navigate('/')
            }
        }
    }

    const fetchOtpData = async (pageNumber = 1) => {
        try {
            setLoading(true)
            const response = await axios.get(`/api/patron/otp`, {
                params: {
                    pageNumber: pageNumber
                }
            })
            if (response.status === 200) {
                setOtpData(response.data.otps || [])
            }
        } catch (error) {
            if (error.response?.status === 403) {
                toast.error('Access denied - Super admin privileges required')
            } else if (error.response?.status === 404) {
                setOtpData([])
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Failed to fetch OTP data')
            }
            if (error.response?.status !== 404) {
                setOtpData([])
            }
        } finally {
            setLoading(false)
        }
    }

    const fetchOtpCount = async () => {
        try {
            const response = await axios.get(`/api/patron/otp/pagecount`)
            if (response.status === 200) {
                setOtpCount(response.data.otpCount || 0)
            }
        } catch (error) {
            console.error('Failed to fetch OTP count:', error)
        }
    }

    const handlePageChange = (page) => {
        setCurrentPage(page)
        fetchOtpData(page)
    }

    const handleDeleteOtp = async (otpId) => {
        try {
            const response = await axios.delete(`/api/patron/otp/${otpId}`)
            if (response.status === 200) {
                toast.success('OTP record deleted successfully')
                fetchOtpCount()
                fetchOtpData(currentPage)
            }
        } catch (error) {
            if (error.response?.status === 403) {
                toast.error('Access denied - Super admin privileges required')
            } else if (error.response?.status === 404) {
                toast.error('OTP record not found')
            } else if (error.response?.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Failed to delete OTP record')
            }
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    useEffect(() => {
        fetchOtpCount()
        fetchOtpData(currentPage)
    }, [currentPage])

    const formatDate = (dateString) => {
        if (!dateString) return 'N/A'
        return new Date(dateString).toLocaleString()
    }

    const getResendStatus = (sentAt) => {
        if (!sentAt) {
            return {label: 'Unknown', color: 'default'}
        }

        const sentTime = new Date(sentAt).getTime()
        const resendAvailableAt = sentTime + RESEND_COOLDOWN_MINUTES * 60 * 1000
        const now = Date.now()

        if (now >= resendAvailableAt) {
            return {label: 'Resend allowed', color: 'green'}
        }

        const waitMinutes = Math.max(1, Math.ceil((resendAvailableAt - now) / (60 * 1000)))
        return {label: `Cooldown (${waitMinutes}m)`, color: 'orange'}
    }

    const columns = [
        {
            title: 'Record ID',
            dataIndex: 'otpId',
            key: 'otpId',
            width: 90
        },
        {
            title: 'User ID',
            dataIndex: 'userId',
            key: 'userId',
            width: 80
        },
        {
            title: 'Channel',
            dataIndex: 'otpType',
            key: 'otpType',
            width: 100,
            render: (text) => <Tag color="blue">{text}</Tag>
        },
        {
            title: 'User Email',
            dataIndex: ['user', 'email'],
            key: 'userEmail',
            width: 200
        },
        {
            title: 'User Name',
            key: 'userName',
            width: 180,
            render: (_, record) => {
                const firstName = record.user?.account?.patronAccount?.firstName || ''
                const lastName = record.user?.account?.patronAccount?.lastName || ''
                return `${firstName} ${lastName}`.trim() || 'N/A'
            }
        },
        {
            title: 'Phone Number',
            dataIndex: ['user', 'account', 'patronAccount', 'phoneNumber'],
            key: 'phoneNumber',
            width: 150
        },
        {
            title: 'Phone Verified',
            key: 'phoneVerified',
            width: 120,
            render: (_, record) => (
                <Tag color={record.user?.phoneNumberVerified ? 'green' : 'gold'}>
                    {record.user?.phoneNumberVerified ? 'Yes' : 'Pending'}
                </Tag>
            )
        },
        {
            title: 'Resend Status',
            key: 'resendStatus',
            width: 140,
            render: (_, record) => {
                const status = getResendStatus(record.sentAt)
                return <Tag color={status.color}>{status.label}</Tag>
            }
        },
        {
            title: 'Last Sent At',
            dataIndex: 'sentAt',
            key: 'sentAt',
            width: 180,
            render: (text) => formatDate(text)
        },
        {
            title: 'Action',
            key: 'action',
            width: 100,
            render: (_, record) => (
                <Popconfirm
                    title="Delete OTP record?"
                    description="This clears the send-time record only. The code itself is managed by Twilio."
                    onConfirm={() => handleDeleteOtp(record.otpId)}
                    okText="Yes"
                    cancelText="No"
                >
                    <Button danger icon={<DeleteOutlined/>} size="small"/>
                </Popconfirm>
            )
        }
    ]

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="OTP Send Records"/>
                <div className="dashboard-content-container">
                    <p className="otp-page-note">
                        OTP codes are sent and verified by Twilio. This page shows when a code was last sent and resend
                        cooldown status.
                    </p>
                    <div className="mt-4">
                        <Table
                            columns={columns}
                            dataSource={otpData}
                            loading={loading}
                            rowKey="otpId"
                            pagination={false}
                            scroll={{
                                x: 1200,
                                y: 500
                            }}
                            rowClassName={(record, index) =>
                                index % 2 === 0 ? 'row-even' : 'row-odd'
                            }
                        />
                        <div style={{marginTop: 16, display: 'flex', justifyContent: 'center'}}>
                            <Pagination
                                current={currentPage}
                                total={otpCount}
                                pageSize={10}
                                showSizeChanger={false}
                                showQuickJumper={true}
                                showTotal={false}
                                simple={false}
                                size="small"
                                onChange={handlePageChange}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </>
    )
}

export default OTP
