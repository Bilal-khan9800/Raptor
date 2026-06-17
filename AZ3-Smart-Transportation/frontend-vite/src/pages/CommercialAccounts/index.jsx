import React, {useEffect, useState} from 'react'
import DashboardHeader from '../../components/DashboardHeader'
import axios from '../../utils/axios'
import {toast} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import {useNavigate} from 'react-router-dom'
import {Button, Dropdown, Input, Modal, Pagination, Select, Table, Upload} from 'antd'
import {UploadOutlined} from '@ant-design/icons'

function CommercialAccounts() {
    const [fileList, setFileList] = useState([])
    const [isModalVisible, setIsModalVisible] = useState(false)
    const [newUsersData, setNewUsersData] = useState([])
    const [isEditModalVisible, setIsEditModalVisible] = useState(false)
    const [currpage, setCurrentPage] = useState(1)
    const [totpage, setTotalPage] = useState(1)
    const [uploading, setUploading] = useState(false)
    const [ratePlanOptions, setRatePlanOptions] = useState([])
    const navigate = useNavigate()
    const [newCommercialUser, setNewCommercialUser] = useState({
        profilePicture: '',
        password: '',
        email: '',
        clipperCode: '',
        companyName: '',
        businessAddress: '',
        ratePlanId: ''
    })
    const [commercialUserToBeUpdated, setCommercialUserToBeUpdated] = useState({
        commercialAccountId: '',
        clipperCode: '',
        companyName: '',
        businessAddress: '',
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
            title: 'Commercial Account Id',
            dataIndex: 'commercialAccountId',
            key: 'commercialAccountId'
        },
        {
            title: 'Company Name',
            dataIndex: 'companyName',
            key: 'companyName'
        },
        {
            title: 'Business Address',
            dataIndex: 'businessAddress',
            key: 'businessAddress'
        },
        {
            title: 'Clipper Code',
            dataIndex: 'clipperCode',
            key: 'clipperCode'
        },
        {
            title: 'Rate Plan Id',
            dataIndex: 'ratePlanId',
            key: 'ratePlanId'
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
                                    key: 'viewResources',
                                    label: 'View Resources',
                                    onClick: () => handleViewResources(record)
                                },
                                {
                                    key: 'viewRoutesHistory',
                                    label: 'View Routes History',
                                    onClick: () => handleViewHistory(record, 1)
                                }
                            ]
                        }}
                    >
                        <Button>Actions</Button>
                    </Dropdown>
                </>
            )
        },
        {
            title: 'Action',
            key: 'action',
            render: (text, record) => (
                <Button onClick={() => handleEditClick(record)}>Edit</Button>
            )
        },
        {
            title: 'Action',
            key: 'action',
            render: (text, record) => (
                <Button onClick={() => handleDeleteClick(record)}>Delete</Button>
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
        navigate(`/webusers?accountId=${record.commercialAccountId}&type=commercial`)
    }

    const handleViewResources = (record) => {
        navigate(`/driveresources?accountId=${record.account?.accountId}&type=commercial`)
    }

    const handleViewHistory = async (record, pageNumber) => {
        try {
            const response = await axios.get(
                `/api/user/history?pageNumber=${pageNumber}&accountId=${record.account?.accountId}`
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
            // console.error("Error fetching User History", error);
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
            const response = await axios.get(`/api/commercial/pagecount`)
            setTotalPage(response.data.commercialAccountsCount)
        } catch (error) {
            if (error.response?.status === 500) {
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

    useEffect(() => {
        const fetchRatePlans = async () => {
            try {
                const response = await axios.get(`/api/rateplan/options`)
                if (response.status === 200) {
                    setRatePlanOptions(response.data.ratePlanOptions)
                }
            } catch (error) {
                // console.error("Error fetching rate plans", error);
            }
        }
        fetchRatePlans()
    }, [])

    const fetchData = async () => {
        try {
            const response = await axios.get(`/api/commercial?pageNumber=${currpage}`)
            if (response.status === 200) {
                setNewUsersData(response?.data?.commercialAccounts)
            }
        } catch (error) {
            if (error.response?.status !== 404) {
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
        setUserHistoryModal(false)
    }

    const handleEditClick = (record) => {
        setCommercialUserToBeUpdated({
            commercialAccountId: record.commercialAccountId,
            clipperCode: record.clipperCode,
            companyName: record.companyName,
            businessAddress: record.businessAddress,
            ratePlanId: record.ratePlanId
        })
        setIsEditModalVisible(true)
    }

    const handleDeleteClick = async (record) => {
        try {
            const response = await axios.delete(
                `/api/commercial/${record?.commercialAccountId}`
            )
            if (response.status === 200) {
                toast.success('User deleted successfully')
                fetchData()
            } else {
                toast.error(response.message)
                fetchData()
            }
        } catch (error) {
            if (error.response?.status !== 404) {
                toast.error('error deleting the user!')
            }
            fetchData()
        }
    }

    const handleAddUser = async () => {
        try {
            setUploading(true)
            let profileBase64 = ''
            if (fileList.length > 0) {
                profileBase64 = await convertImageToBase64(fileList[0].originFileObj)
            }
            const response = await axios.post(`/api/commercial`, {
                profilePicture: profileBase64,
                password: newCommercialUser.password,
                email: newCommercialUser.email,
                clipperCode: newCommercialUser.clipperCode,
                companyName: newCommercialUser.companyName,
                businessAddress: newCommercialUser.businessAddress,
                ratePlanId: newCommercialUser.ratePlanId
            })
            if (response.status === 201) {
                toast.success('commercial User created successfully')
            } else {
                toast.error(response.message)
            }
        } catch (error) {
            toast.error('Error creating Commercial User')
        } finally {
            setUploading(false)
            setNewCommercialUser({
                profilePicture: '',
                password: '',
                email: '',
                clipperCode: '',
                companyName: '',
                businessAddress: '',
                ratePlanId: ''
            })
            setFileList([])
            setIsModalVisible(false)
            fetchData()
        }
    }

    const handleEditCommercialAccount = async () => {
        try {
            const response = await axios.patch(
                `/api/commercial/${commercialUserToBeUpdated.commercialAccountId}`,
                {
                    clipperCode: commercialUserToBeUpdated.clipperCode,
                    companyName: commercialUserToBeUpdated.companyName,
                    businessAddress: commercialUserToBeUpdated.businessAddress,
                    ratePlanId: commercialUserToBeUpdated.ratePlanId
                }
            )
            if (response.status === 201) {
                toast.success('Commercial User Edited successfully')
            } else {
                toast.error(response.message)
            }
        } catch (error) {
            toast.error(error)
        } finally {
            setCommercialUserToBeUpdated({
                commercialAccountId: '',
                clipperCode: '',
                companyName: '',
                businessAddress: '',
                ratePlanId: ''
            })
            setIsEditModalVisible(false)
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

    return (
        <>
            <div className="dashboard-content">
                <DashboardHeader btnText="Refresh" pageTitle="Commercial Accounts"/>
                <div className="dashboard-content-container">
                    <div className="dashboard-content-header">
                        <Button className="primary" onClick={showModal}>
                            Add New Commercial User
                        </Button>

                        <Modal
                            title={'Add New Commercial User'}
                            open={isModalVisible}
                            onCancel={handleCancel}
                            onOk={handleAddUser}
                        >
                            <h3>Profile Picture</h3>
                            <Upload
                                fileList={fileList}
                                beforeUpload={() => false}
                                onChange={handleChange}
                            >
                                <Button icon={<UploadOutlined/>}>Upload Profile Picture</Button>
                            </Upload>
                            <h3>Email</h3>
                            <Input
                                placeholder="Email"
                                value={newCommercialUser.email}
                                type="email"
                                onChange={(e) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        email: e.target.value
                                    })
                                }
                            />
                            <h3>Password</h3>
                            <Input
                                placeholder="Password"
                                type="password"
                                value={newCommercialUser.password}
                                onChange={(e) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        password: e.target.value
                                    })
                                }
                            />
                            <h3>Company Name</h3>
                            <Input
                                placeholder="Company Name"
                                type="text"
                                value={newCommercialUser.companyName}
                                onChange={(e) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        companyName: e.target.value
                                    })
                                }
                            />
                            <h3>Business Address</h3>
                            <Input
                                placeholder="Business Address"
                                type="text"
                                value={newCommercialUser.businessAddress}
                                onChange={(e) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        businessAddress: e.target.value
                                    })
                                }
                            />
                            <h3>Clipper Code</h3>
                            <Input
                                placeholder="Clipper Code"
                                type="text"
                                value={newCommercialUser.clipperCode}
                                onChange={(e) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        clipperCode: e.target.value
                                    })
                                }
                            />
                            <h3>Rate Plan</h3>
                            <Select
                                placeholder="Select a Rate Plan"
                                allowClear
                                style={{width: '100%'}}
                                onChange={(value) =>
                                    setNewCommercialUser({
                                        ...newCommercialUser,
                                        ratePlanId: value
                                    })
                                }
                            >
                                {ratePlanOptions.map((option) => (
                                    <Select.Option key={option.ratePlanId} value={option.ratePlanId}>
                                        {option.ratePlanName}
                                    </Select.Option>
                                ))}
                            </Select>
                        </Modal>

                        <Modal
                            title={'Edit Commercial User'}
                            open={isEditModalVisible}
                            onCancel={handleCancel}
                            onOk={handleEditCommercialAccount}
                        >
                            <h3>Company Name</h3>
                            <Input
                                placeholder="Company Name"
                                type="text"
                                value={commercialUserToBeUpdated.companyName}
                                onChange={(e) =>
                                    setCommercialUserToBeUpdated({
                                        ...commercialUserToBeUpdated,
                                        companyName: e.target.value
                                    })
                                }
                            />
                            <h3>Business Address</h3>
                            <Input
                                placeholder="Business Address"
                                type="text"
                                value={commercialUserToBeUpdated.businessAddress}
                                onChange={(e) =>
                                    setCommercialUserToBeUpdated({
                                        ...commercialUserToBeUpdated,
                                        businessAddress: e.target.value
                                    })
                                }
                            />
                            <h3>Clipper Code</h3>
                            <Input
                                placeholder="Clipper Code"
                                type="text"
                                value={commercialUserToBeUpdated.clipperCode}
                                onChange={(e) =>
                                    setCommercialUserToBeUpdated({
                                        ...commercialUserToBeUpdated,
                                        clipperCode: e.target.value
                                    })
                                }
                            />
                            <h3>Rate Plan</h3>
                            <Select
                                placeholder="Select a Rate Plan"
                                allowClear
                                style={{width: '100%'}}
                                onChange={(value) =>
                                    setCommercialUserToBeUpdated({
                                        ...commercialUserToBeUpdated,
                                        ratePlanId: value
                                    })
                                }
                                value={commercialUserToBeUpdated.ratePlanId}
                            >
                                {ratePlanOptions.map((option) => (
                                    <Select.Option key={option.ratePlanId} value={option.ratePlanId}>
                                        {option.ratePlanName}
                                    </Select.Option>
                                ))}
                            </Select>
                        </Modal>
                    </div>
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
                            simple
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

export default CommercialAccounts

