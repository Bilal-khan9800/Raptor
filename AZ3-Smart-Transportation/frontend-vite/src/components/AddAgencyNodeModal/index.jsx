import React from 'react'
import {Form, Input, Modal} from 'antd'

const AddAgencyNodeModal = ({isVisible, onOk, onCancel, coordinates}) => {
    const [form] = Form.useForm()

    const handleOk = () => {
        form
            .validateFields()
            .then((values) => {
                onOk(values)
                form.resetFields()
            })
            .catch((info) => {
                console.log('Validate Failed:', info)
            })
    }

    const handleCancel = () => {
        onCancel()
        form.resetFields()
    }

    return (
        <Modal
            title="Create a new Az3 Agency Node"
            open={isVisible}
            onOk={handleOk}
            onCancel={handleCancel}
        >
            <Form form={form} layout="vertical">
                <Form.Item
                    label="Agency Node ID"
                    name="agencyNodeId"
                    rules={[
                        {required: true, message: 'Please input the Agency Node ID!'}
                    ]}
                >
                    <Input/>
                </Form.Item>
                <Form.Item label="Latitude">
                    <Input value={coordinates ? coordinates[1] : ''} disabled/>
                </Form.Item>
                <Form.Item label="Longitude">
                    <Input value={coordinates ? coordinates[0] : ''} disabled/>
                </Form.Item>
                <Form.Item
                    label="Agency Node Name"
                    name="agencyNodeName"
                    rules={[
                        {required: true, message: 'Please input the Agency Node Name!'}
                    ]}
                >
                    <Input/>
                </Form.Item>
                <Form.Item
                    label="Agency Node Description"
                    name="description"
                    rules={[
                        {required: false, message: 'Please input the Agency Node Description!'}
                    ]}
                >
                    <Input/>
                </Form.Item>
                <Form.Item label="Stop Type">
                    <Input value="STOP(AZ3)" disabled/>
                </Form.Item>
            </Form>
        </Modal>
    )
}

export default AddAgencyNodeModal

