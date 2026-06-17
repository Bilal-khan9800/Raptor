import React, {useCallback, useEffect, useMemo, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import {useLocation, useNavigate} from 'react-router-dom'
import {Avatar, Button, Input, Modal, Pagination, Popconfirm, Space, Table} from 'antd'
import {EditOutlined, UserOutlined} from '@ant-design/icons'
import {FcFullTrash} from 'react-icons/fc'
import './styles.css'

function Users() {
    const location = useLocation()
    const queryParams = new URLSearchParams(location.search)
    const accountId = queryParams.get('accountId')
    const accountType = queryParams.get('type')

    const [newUsersData, setNewUsersData] = useState([])
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [currentUserRole, setCurrentUserRole] = useState('')
    const [isAddAdminModalOpen, setIsAddAdminModalOpen] = useState(false)
    const [newAdminEmail, setNewAdminEmail] = useState('')
    const [newAdminPassword, setNewAdminPassword] = useState('')
    const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
    const [passwordUserId, setPasswordUserId] = useState(null)
    const [newAdminPasswordForUser, setNewAdminPasswordForUser] = useState('')
    const [isSubmittingPasswordChange, setIsSubmittingPasswordChange] = useState(false)
    const [isSubmittingAdmin, setIsSubmittingAdmin] = useState(false)
    const navigate = useNavigate()

    const cancelDelete = () => {
        toast.warn('Delete canceled')
    }

    const GetPagination = async () => {
        try {
            const response = await axios.get(`/api/user/pagecount`, {
                params: {
                    accountId: accountId,
                    accountType: accountType
                }
            })
            setTotalPage(response.data.usersCount)
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Error fetching Page Count')
            }
        }
    }

    const fetchData = async () => {
        try {
            const response = await axios.get(
                `/api/user?pageNumber=${currpage}`,
                {
                    params: {
                        accountId: accountId,
                        accountType: accountType
                    }
                }
            )
            if (response.status === 200) {
                setNewUsersData(response?.data?.users)
            }
        } catch (error) {
            toast.error('Error fetching data: ' + error.message)
        }
    }

    const handleDeleteAdmin = useCallback(
        async (userId) => {
            try {
                const response = await axios.delete(`/api/user/admin/${userId}`)
                if (response.status === 200) {
                    toast.success('Admin deleted successfully')
                    fetchData()
                    GetPagination()
                }
            } catch (error) {
                toast.error(
                    error.response?.data?.message ||
                    'Failed to delete admin: ' + error.message
                )
            }
        },
        [accountId, accountType, currpage]
    )

    const openAddAdminModal = () => {
        setIsAddAdminModalOpen(true)
    }

    const closeAddAdminModal = () => {
        if (isSubmittingAdmin) return
        setIsAddAdminModalOpen(false)
        setNewAdminEmail('')
        setNewAdminPassword('')
    }

    const handleCreateAdmin = async () => {
        const email = newAdminEmail.trim()
        const password = newAdminPassword.trim()

        if (!email || !password) {
            toast.error('Email and password are required')
            return
        }

        // Same pattern used on backend (login validation)
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        if (!emailRegex.test(email)) {
            toast.error('Please enter a valid email address')
            return
        }

        try {
            setIsSubmittingAdmin(true)
            const response = await axios.post('/api/user/admin', {
                email,
                password
            })

            if (response.status === 200 || response.status === 201) {
                toast.success('Admin created successfully')
                closeAddAdminModal()
                fetchData()
                GetPagination()
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                'Failed to create admin: ' + error.message
            )
        } finally {
            setIsSubmittingAdmin(false)
        }
    }

    const openPasswordModal = (userId) => {
        setPasswordUserId(userId)
        setNewAdminPasswordForUser('')
        setIsPasswordModalOpen(true)
    }

    const closePasswordModal = () => {
        if (isSubmittingPasswordChange) return
        setIsPasswordModalOpen(false)
        setPasswordUserId(null)
        setNewAdminPasswordForUser('')
    }

    const handleChangeAdminPassword = async () => {
        const password = newAdminPasswordForUser.trim()
        if (!password) {
            toast.error('Password is required')
            return
        }

        try {
            setIsSubmittingPasswordChange(true)
            const response = await axios.patch(
                `/api/user/admin/${passwordUserId}/password`,
                {password}
            )

            if (response.status === 200) {
                toast.success('Admin password updated successfully')
                closePasswordModal()
            }
        } catch (error) {
            toast.error(
                error.response?.data?.message ||
                'Failed to update admin password: ' + error.message
            )
        } finally {
            setIsSubmittingPasswordChange(false)
        }
    }

    const columns = useMemo(
        () => [
            {
                title: 'Profile Picture',
                key: 'profilePicture',
                render: (_, record) => {
                    const roleType = record.role?.roleType
                    const src =
                        record.account?.patronAccount?.profilePicture ||
                        record.account?.agencyAccount?.agencyLogo ||
                        null

                    // Wrapper to keep consistent height for all rows
                    const wrapperStyle = {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 40
                    }

                    // SuperAdmin/Admin: no image/avatar, just spacer to preserve height
                    if (roleType === 'SuperAdmin' || roleType === 'Admin') {
                        return <div style={wrapperStyle}/>
                    }

                    // No image: initial-based avatar with white background
                    if (!src) {
                        return (
                            <div style={wrapperStyle}>
                                <Avatar
                                    icon={<UserOutlined/>}
                                    size={40}
                                    style={{backgroundColor: '#ffffff'}}
                                >
                                    {record.email?.[0]?.toUpperCase()}
                                </Avatar>
                            </div>
                        )
                    }

                    // Image avatar: white background and contained image
                    return (
                        <div style={wrapperStyle}>
                            <Avatar
                                size={40}
                                style={{backgroundColor: '#ffffff'}}
                                src={
                                    <img
                                        src={src}
                                        alt="Profile"
                                        style={{
                                            width: '100%',
                                            height: '100%',
                                            objectFit: 'contain',
                                            backgroundColor: '#ffffff'
                                        }}
                                    />
                                }
                            />
                        </div>
                    )
                }
            },
            {
                title: 'User Id',
                dataIndex: 'userId',
                key: 'id'
            },
            {
                title: 'User Email',
                dataIndex: 'email',
                key: 'email'
            },
            {
                title: 'Role',
                dataIndex: 'role',
                key: 'role',
                render: (role) => <span>{role ? role.roleType : ''}</span>
            },
            ...(currentUserRole === 'SuperAdmin'
                ? [
                    {
                        title: 'Actions',
                        key: 'actions',
                        render: (_, record) => {
                            // Only show delete for Admin users
                            if (record.role?.roleType === 'Admin') {
                                return (
                                    <Space>
                                        <Button
                                            type="text"
                                            icon={<EditOutlined/>}
                                            onClick={() =>
                                                openPasswordModal(
                                                    record.userId
                                                )
                                            }
                                            title="Change Password"
                                        />
                                        <Popconfirm
                                            title="Delete Admin?"
                                            description="Are you sure you want to delete this admin?"
                                            onConfirm={() =>
                                                handleDeleteAdmin(
                                                    record.userId
                                                )
                                            }
                                            onCancel={cancelDelete}
                                            okText="Yes"
                                            cancelText="No"
                                        >
                                            <Button danger>
                                                <FcFullTrash/>
                                            </Button>
                                        </Popconfirm>
                                    </Space>
                                )
                            }
                            return null
                        }
                    }
                ]
                : [])
        ],
        [currentUserRole, handleDeleteAdmin]
    )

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

    const handleAddAdmin = () => {
        openAddAdminModal()
    }

    useEffect(() => {
        GetPagination()
        fetchData()
    }, [currpage])

    useEffect(() => {
        CheckLogin()
    }, [])

    const handlePageChange = (page) => {
        setCurrentPage(page)
    }

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader
                    btnText="Refresh"
                    pageTitle="Users"
                    onRoleChange={setCurrentUserRole}
                    headerButtons={
                        currentUserRole === 'SuperAdmin' ? (
                            <Button type="primary" onClick={handleAddAdmin}>
                                Add an Admin
                            </Button>
                        ) : null
                    }
                />
                <div className="dashboard-content-container">
                    <Table
                        columns={columns}
                        pagination={false}
                        rowClassName={(record, index) =>
                            index % 2 === 0 ? 'row-even' : 'row-odd'
                        }
                        dataSource={newUsersData}
                    />
                    <div className="pagination-container">
                        <Pagination
                            current={currpage}
                            total={totpage}
                            onChange={handlePageChange}
                        />
                    </div>
                </div>
                <Modal
                    title="Add Admin"
                    open={isAddAdminModalOpen}
                    onOk={handleCreateAdmin}
                    onCancel={closeAddAdminModal}
                    confirmLoading={isSubmittingAdmin}
                    okText="Create"
                    cancelText="Cancel"
                    destroyOnClose
                >
                    <div className="form-group">
                        <label>Email *</label>
                        <Input
                            type="email"
                            value={newAdminEmail}
                            onChange={(e) => setNewAdminEmail(e.target.value)}
                            placeholder="Enter admin email"
                        />
                    </div>
                    <div className="form-group" style={{marginTop: 12}}>
                        <label>Password *</label>
                        <Input.Password
                            value={newAdminPassword}
                            onChange={(e) => setNewAdminPassword(e.target.value)}
                            placeholder="Enter admin password"
                        />
                    </div>
                </Modal>
                <Modal
                    title="Change Admin Password"
                    open={isPasswordModalOpen}
                    onOk={handleChangeAdminPassword}
                    onCancel={closePasswordModal}
                    confirmLoading={isSubmittingPasswordChange}
                    okText="Update"
                    cancelText="Cancel"
                    destroyOnClose
                >
                    <div className="form-group">
                        <label>New Password *</label>
                        <Input.Password
                            value={newAdminPasswordForUser}
                            onChange={(e) =>
                                setNewAdminPasswordForUser(e.target.value)
                            }
                            placeholder="Enter new admin password"
                        />
                    </div>
                </Modal>
            </div>
        </>
    )
}

export default Users
