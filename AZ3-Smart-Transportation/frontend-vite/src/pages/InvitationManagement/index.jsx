import React, {useEffect, useState} from 'react'
import axios from '../../utils/axios'
import 'react-toastify/dist/ReactToastify.css'
import {toast} from 'react-toastify'
import {Button, Pagination, Popconfirm, Table} from 'antd'
import {DeleteOutlined} from '@ant-design/icons'
import DashboardHeader from '../../components/DashboardHeader'
import {useNavigate} from 'react-router-dom'
import './styles.css'

function InvitationManagement() {
    const navigate = useNavigate()
    const [invitedUsers, setInvitedUsers] = useState([])
    const [invitedUserCount, setInvitedUserCount] = useState(0)
    const [currentPage, setCurrentPage] = useState(1)
    const [loadingInvitations, setLoadingInvitations] = useState(false)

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

    // Fetch invited users list
    const fetchInvitedUsers = async (page) => {
        setLoadingInvitations(true)
        try {
            const response = await axios.get(`/api/userInvitation`, {
                params: {pageNumber: page}
            })
            setInvitedUsers(response.data.invitedUsers)
        } catch (error) {
            if (error.response) {
                if (error.response.status === 404) {
                    // No invitations found, clear list
                    setInvitedUsers([])
                } else {
                    const msg = error.response.data?.message || 'Failed to fetch invited users'
                    toast.error(msg)
                }
            } else {
                toast.error(error.message || 'Failed to fetch invited users')
            }
        } finally {
            setLoadingInvitations(false)
        }
    }

    // Fetch total invited user count
    const fetchInvitedUserCount = async () => {
        try {
            const response = await axios.get(`/api/userInvitation/pagecount`)
            const count = response.data.invitedUserCount
            setInvitedUserCount(count)
            return count
        } catch (error) {
            toast.error('Failed to fetch invited user count')
            return 0
        }
    }

    // Check login on mount
    useEffect(() => {
        CheckLogin()
    }, [])

    // Load data on mount and page change
    useEffect(() => {
        fetchInvitedUserCount()
        fetchInvitedUsers(currentPage)
    }, [currentPage])

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Invitation Management"/>
                <div className="dashboard-content-container">
                    <div className="mt-4">
                        <Table
                            columns={[
                                {title: 'Phone', dataIndex: 'inviteePhone', key: 'inviteePhone'},
                                {
                                    title: 'Email',
                                    dataIndex: 'inviteeEmail',
                                    key: 'inviteeEmail',
                                    render: (email) => email || <span style={{color: 'gray'}}>none</span>
                                },
                                {title: 'Status', dataIndex: 'status', key: 'status'},
                                {
                                    title: 'Action',
                                    key: 'action',
                                    render: (_text, record) => (
                                        <Popconfirm
                                            title="Delete invitation?"
                                            onConfirm={async () => {
                                                try {
                                                    const res = await axios.delete(
                                                        `/api/userInvitation/${record.invitationId}`
                                                    )
                                                    if (res.status === 200) {
                                                        toast.success('Invitation deleted successfully')
                                                        const newCount = await fetchInvitedUserCount()
                                                        const lastPage = Math.max(Math.ceil(newCount / 10), 1)
                                                        setCurrentPage(lastPage)
                                                        fetchInvitedUsers(lastPage)
                                                    }
                                                } catch (error) {
                                                    toast.error(
                                                        error.response?.data?.message || 'Failed to delete invitation'
                                                    )
                                                }
                                            }}
                                            okText="Yes"
                                            cancelText="No"
                                        >
                                            <Button danger icon={<DeleteOutlined/>}/>
                                        </Popconfirm>
                                    )
                                }
                            ]}
                            dataSource={invitedUsers}
                            loading={loadingInvitations}
                            rowKey="invitationId"
                            pagination={false}
                        />
                        <div style={{marginTop: 16, display: 'flex', justifyContent: 'center'}}>
                            <Pagination
                                current={currentPage}
                                total={invitedUserCount}
                                pageSize={10}
                                onChange={(page) => setCurrentPage(page)}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </>
    )
}

export default InvitationManagement
