import React, {useEffect, useState} from 'react'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import {useNavigate} from 'react-router-dom'
import './styles.css'
import {Button, Dropdown, Input, Modal, Pagination, Table, Upload} from 'antd'
import {UploadOutlined} from '@ant-design/icons'
import axios from '../../utils/axios'
import DashboardHeader from '../../components/DashboardHeader'

function PatronAccounts() {
    const [fileList, setFileList] = useState([])
    const [isModalVisible, setIsModalVisible] = useState(false)
    const [isEditModalVisible, setIsEditModalVisible] = useState(false)
    const [newUsersData, setNewUsersData] = useState([])
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [uploading, setUploading] = useState(false)
    const navigate = useNavigate()
    const [newPatronUser, setNewPatronUser] = useState({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        phoneNumber: '',
        countryCode: '',
        address: '',
        city: '',
        stateProvince: '',
        zipPostalCode: '',
        ratePlanId: '',
        profilePicture: ''
    })
    const [patronUserToBeUpdated, setPatronUserToBeUpdated] = useState({
        patronAccountId: '',
        firstName: '',
        lastName: '',
        phoneNumber: '',
        address: '',
        city: '',
        stateProvince: '',
        zipPostalCode: '',
        ratePlanId: ''
    })
    const [UserHistory, setUserHistory] = useState([])
    const [UserHistoryModal, setUserHistoryModal] = useState(false)
    const [tableParams, setTableParams] = useState({
        pagination: {
            current: 1,
            pageSize: 12,
            total: 0
        }
    })
    const [selectedRecord, setSelectedRecord] = useState(null)

    const columns = [
        {
            title: 'Patron Account Id',
            dataIndex: 'patronAccountId',
            key: 'patronAccountId'
        },
        {
            title: 'First Name',
            dataIndex: 'firstName',
            key: 'firstName'
        },
        {
            title: 'Last Name',
            dataIndex: 'lastName',
            key: 'lastName'
        },
        {
            title: 'Address',
            dataIndex: 'address',
            key: 'address'
        },
        {
            title: 'City',
            dataIndex: 'city',
            key: 'city'
        },
        {
            title: 'State Province',
            dataIndex: 'stateProvince',
            key: 'stateProvince'
        },
        {
            title: 'Postal Code',
            dataIndex: 'zipPostalCode',
            key: 'zipPostalCode'
        },
        {
            title: 'Phone Number',
            dataIndex: 'phoneNumber',
            key: 'phoneNumber'
        },
        {
            title: 'Patron Fare Category',
            dataIndex: 'fareCategory',
            key: 'fareCategory'
        },
        {
            title: 'Action',
            key: 'action',
            render: (text, record) => (
                <>
                    <Dropdown
                        menu={{
                            items: [
                                {
                                    key: 'viewUsers',
                                    label: 'View Users',
                                    onClick: () => handleViewUsers(record)
                                },
                                {
                                    key: 'showRoutes',
                                    label: 'Show Routes',
                                    onClick: () => handleShowRoutes(record)
                                },
                                {
                                    key: 'editUser',
                                    label: 'Edit User',
                                    onClick: () => handleEditClick(record)
                                },
                                {
                                    key: 'deleteUser',
                                    label: 'Delete User',
                                    onClick: () => handleDeleteClick(record)
                                }
                            ]
                        }}
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                </>
            )
        }
    ]

    const userHistoryColumns = [
        {
            title: 'Origin City',
            dataIndex: 'originCity',
            key: 'originCity'
        },
        {
            title: 'Origin Address',
            dataIndex: 'originAddress',
            key: 'originAddress'
        },
        {
            title: 'Destination City',
            dataIndex: 'destinationCity',
            key: 'destinationCity'
        },
        {
            title: 'Destination Address',
            dataIndex: 'destinationAddress',
            key: 'destinationAddress'
        },
        {
            title: 'Departure Time',
            dataIndex: 'departureTime',
            key: 'departureTime'
        },
        {
            title: 'Status',
            dataIndex: 'status',
            key: 'status'
        },
        {
            title: 'Resource Type',
            dataIndex: 'resourceType',
            key: 'resourceType'
        }
    ]

    const handleViewUsers = (record) => {
        navigate(`/webusers?accountId=${record.patronAccountId}&type=patron`)
    }

    const handleShowRoutes = (record) => {
        navigate('/routesTable', {state: {patronAccountId: record.patronAccountId}})
    }

    const handleViewHistory = async (record, pageNumber) => {
        try {
            const response = await axios.get(
                `/api/user/history?pageNumber=${pageNumber}&accountId=${record.account.accountId}`
            )
            if (response.status === 200) {
                setSelectedRecord(record)
                setUserHistory(response.data.routeHistory)
                setTableParams({
                    ...tableParams,
                    pagination: {
                        ...tableParams.pagination,
                        current: pageNumber,
                        total: response.data.pageCount * 12
                    }
                })
                setUserHistoryModal(true)
            }
        } catch (error) {
            // Handle error silently
        }
    }

    const handleTableChange = (pagination) => {
        handleViewHistory(selectedRecord, pagination)
    }

    const handleChange = ({fileList}) => {
        setFileList(fileList)
    }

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
            const response = await axios.get(`/api/patron/pagecount`)
            setTotalPage(response?.data?.patronAccountsCount)
        } catch (error) {
            if (error.response && error.response.status === 500) {
                toast.error('Server Error: ' + error.response.data)
            } else {
                toast.error('Error fetching Page Count')
            }
        }
    }

    useEffect(() => {
        GetPagination()
        fetchData()
    }, [currpage])

    const fetchData = async () => {
        try {
            const response = await axios.get(`/api/patron?pageNumber=${currpage}`)
            if (response.status === 200) {
                setNewUsersData(response?.data?.patronAccounts)
            }
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                toast.error('Error fetching the users!')
            } else {
                if (newUsersData.length === 0) {
                    toast.error('No data found!')
                }
                setNewUsersData([])
            }
        }
    }

    useEffect(() => {
        CheckLogin()
    }, [])

    const handlePageChange = (page) => {
        setCurrentPage(page)
    }

    const showModal = () => {
        setIsModalVisible(true)
    }

    const handleCancel = () => {
        setIsModalVisible(false)
        setIsEditModalVisible(false)
        setUserHistoryModal(false)
    }

    const handleEditClick = (record) => {
        setPatronUserToBeUpdated({
            patronAccountId: record.patronAccountId,
            firstName: record.firstName,
            lastName: record.lastName,
            phoneNumber: record.phoneNumber,
            address: record.address,
            city: record.city,
            stateProvince: record.stateProvince,
            zipPostalCode: record.zipPostalCode
        })
        setIsEditModalVisible(true)
    }

    const handleDeleteClick = async (record) => {
        try {
            const response = await axios.delete(
                `/api/patron/${record?.patronAccountId}`
            )
            if (response.status === 200) {
                toast.success('User deleted successfully')
                fetchData()
            } else {
                toast.error(response.message)
                fetchData()
            }
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                toast.error('error deleting the user!')
            }
            fetchData()
        }
    }

    const convertImageToBase64 = (imageFile) => {
        return new Promise((resolve) => {
            const reader = new FileReader()
            reader.onload = (e) => {
                resolve(e.target.result)
            }
            reader.readAsDataURL(imageFile)
        })
    }

    const handleAddPatron = async () => {
        try {
            setUploading(true)
            let profileBase64 = ''
            if (fileList.length > 0) {
                profileBase64 = await convertImageToBase64(fileList[0].originFileObj)
            }
            const response = await axios.post(`/api/patron`, {
                profilePicture: profileBase64,
                firstName: newPatronUser.firstName,
                lastName: newPatronUser.lastName,
                email: newPatronUser.email,
                password: newPatronUser.password,
                phoneNumber: newPatronUser.phoneNumber,
                countryCode: newPatronUser.countryCode,
                address: newPatronUser.address,
                city: newPatronUser.city,
                stateProvince: newPatronUser.stateProvince,
                zipPostalCode: newPatronUser.zipPostalCode
            })
            if (response.status === 201) {
                toast.success('Patron user created successfully')
            } else {
                toast.error('Failed to create Patron user')
            }
        } catch (error) {
            toast.error('Error creating patron user')
        } finally {
            setUploading(false)
            setNewPatronUser({
                firstName: '',
                lastName: '',
                email: '',
                password: '',
                phoneNumber: '',
                countryCode: '',
                address: '',
                city: '',
                stateProvince: '',
                zipPostalCode: '',
                profilePicture: ''
            })
            setFileList([])
            setIsModalVisible(false)
            fetchData()
        }
    }

    const handleEditPatronAccount = async () => {
        try {
            const response = await axios.patch(
                `/api/patron/${patronUserToBeUpdated.patronAccountId}`,
                {
                    firstName: patronUserToBeUpdated.firstName,
                    lastName: patronUserToBeUpdated.lastName,
                    phoneNumber: patronUserToBeUpdated.phoneNumber,
                    address: patronUserToBeUpdated.address,
                    city: patronUserToBeUpdated.city,
                    stateProvince: patronUserToBeUpdated.stateProvince,
                    zipPostalCode: patronUserToBeUpdated.zipPostalCode
                }
            )
            if (response.status === 201) {
                toast.success('Patron User Edited successfully')
            } else {
                toast.error('Failed to update patron user')
            }
        } catch (error) {
            toast.error(error)
        } finally {
            setPatronUserToBeUpdated({
                patronAccountId: '',
                firstName: '',
                lastName: '',
                phoneNumber: '',
                address: '',
                city: '',
                stateProvince: '',
                zipPostalCode: ''
            })
            setIsEditModalVisible(false)
            fetchData()
        }
    }

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Patron Accounts"/>
                <div className="dashboard-content-container">

                    <Modal
                        title={'Add New Patron User'}
                        open={isModalVisible}
                        onCancel={handleCancel}
                        onOk={handleAddPatron}
                    >
                        <h3>Profile Picture</h3>
                        <Upload
                            fileList={fileList}
                            beforeUpload={() => false}
                            onChange={handleChange}
                        >
                            <Button icon={<UploadOutlined/>}>Upload Profile Picture</Button>
                        </Upload>
                        <h3>First Name</h3>
                        <Input
                            placeholder="First Name"
                            type="text"
                            value={newPatronUser.firstName}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    firstName: e.target.value
                                })
                            }
                        />
                        <h3>Last Name</h3>
                        <Input
                            placeholder="Last Name"
                            type="text"
                            value={newPatronUser.lastName}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    lastName: e.target.value
                                })
                            }
                        />
                        <h3>Email</h3>
                        <Input
                            placeholder="Email"
                            value={newPatronUser.email}
                            type="email"
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    email: e.target.value
                                })
                            }
                        />
                        <h3>Password</h3>
                        <Input
                            placeholder="Password"
                            type="password"
                            value={newPatronUser.password}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    password: e.target.value
                                })
                            }
                        />
                        <h3>Mobile Number</h3>
                        <Input
                            placeholder="Mobile Number"
                            type="text"
                            value={newPatronUser.phoneNumber}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    phoneNumber: e.target.value
                                })
                            }
                        />
                        <h3>Country Code</h3>
                        <Input
                            placeholder="Country Code"
                            type="text"
                            value={newPatronUser.countryCode}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    countryCode: e.target.value
                                })
                            }
                        />
                        <h3>Address</h3>
                        <Input
                            placeholder="Address"
                            type="text"
                            value={newPatronUser.address}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    address: e.target.value
                                })
                            }
                        />
                        <h3>City</h3>
                        <Input
                            placeholder="City"
                            type="text"
                            value={newPatronUser.city}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    city: e.target.value
                                })
                            }
                        />
                        <h3>State Province</h3>
                        <Input
                            placeholder="State Province"
                            type="text"
                            value={newPatronUser.stateProvince}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    stateProvince: e.target.value
                                })
                            }
                        />
                        <h3>Zip Postal Code</h3>
                        <Input
                            placeholder="Zip Postal Code"
                            type="text"
                            value={newPatronUser.zipPostalCode}
                            onChange={(e) =>
                                setNewPatronUser({
                                    ...newPatronUser,
                                    zipPostalCode: e.target.value
                                })
                            }
                        />
                    </Modal>

                    <Modal
                        title={'Edit Patron User'}
                        open={isEditModalVisible}
                        onCancel={handleCancel}
                        onOk={handleEditPatronAccount}
                    >
                        <h3>First Name</h3>
                        <Input
                            placeholder="First Name"
                            type="text"
                            value={patronUserToBeUpdated.firstName}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    firstName: e.target.value
                                })
                            }
                        />
                        <h3>Last Name</h3>
                        <Input
                            placeholder="Last Name"
                            type="text"
                            value={patronUserToBeUpdated.lastName}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    lastName: e.target.value
                                })
                            }
                        />
                        <h3>Mobile Number</h3>
                        <Input
                            placeholder="Mobile Number"
                            type="text"
                            value={patronUserToBeUpdated.phoneNumber}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    phoneNumber: e.target.value
                                })
                            }
                        />
                        <h3>Address</h3>
                        <Input
                            placeholder="Address"
                            type="text"
                            value={patronUserToBeUpdated.address}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    address: e.target.value
                                })
                            }
                        />
                        <h3>City</h3>
                        <Input
                            placeholder="City"
                            type="text"
                            value={patronUserToBeUpdated.city}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    city: e.target.value
                                })
                            }
                        />
                        <h3>State Province</h3>
                        <Input
                            placeholder="State Province"
                            type="text"
                            value={patronUserToBeUpdated.stateProvince}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    stateProvince: e.target.value
                                })
                            }
                        />
                        <h3>Zip Postal Code</h3>
                        <Input
                            placeholder="Zip Postal Code"
                            type="text"
                            value={patronUserToBeUpdated.zipPostalCode}
                            onChange={(e) =>
                                setPatronUserToBeUpdated({
                                    ...patronUserToBeUpdated,
                                    zipPostalCode: e.target.value
                                })
                            }
                        />
                    </Modal>

                    <Table
                        columns={columns}
                        pagination={false}
                        rowClassName={(record, index) =>
                            index % 2 === 0 ? 'row-even' : 'row-odd'
                        }
                        dataSource={newUsersData}
                    />
                    <Modal
                        title={'User History'}
                        open={UserHistoryModal}
                        onCancel={handleCancel}
                        onOk={handleCancel}
                        width={900}
                    >
                        <Table
                            columns={userHistoryColumns}
                            pagination={{
                                ...tableParams.pagination,
                                onChange: handleTableChange
                            }}
                            rowClassName={(record, index) =>
                                index % 2 === 0 ? 'row-even' : 'row-odd'
                            }
                            dataSource={UserHistory}
                        />
                    </Modal>

                    <div className="pagination-container">
                        <Pagination
                            current={currpage}
                            total={totpage}
                            onChange={handlePageChange}
                        />
                    </div>
                </div>
            </div>
        </>
    )
}

export default PatronAccounts
