"""
Tiền xử lý cho inference/trích xuất keypoint.

File này cung cấp các hàm:
- `extract_keypoints(results)`: chuyển kết quả MediaPipe thành mảng (75,3).
- `interpolate_missing_keypoints(seq_75)`: lấp các frame thiếu điểm (forward-fill).
- `compute_hand_movement(seq_75)`: đo độ chuyển động trung bình của hai bàn tay.
- `normalize_sequence_for_tgcn(seq_75)`: chuẩn hoá và dẹt về định dạng (55, T*2) cho TGCN.
- `SlidingWindowBuffer`: buffer trượt hỗ trợ inference real-time.

Ghi chú: Các chỉ số khớp được chọn phải khớp với phần huấn luyện (TGCN).
"""

import numpy as np
import torch

# Các chỉ số khớp được chọn để đưa vào TGCN (phải khớp với training)
BODY_INDICES = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24]
# HAND_INDICES bao gồm các chỉ số landmark của hai bàn tay trong mảng 75 điểm
HAND_INDICES = list(range(33, 75))
# TGCN_INDICES là tập 55 khớp được dùng làm input cho mô hình
TGCN_INDICES = BODY_INDICES + HAND_INDICES


def extract_keypoints(results):
    """Trích landmark từ `results` (MediaPipe) và nối thành mảng (75,3).

    Nếu phần pose/tay không có landmark thì trả mảng zeros tương ứng.
    """
    pose = np.array([[res.x, res.y, res.z] for res in results.pose_landmarks.landmark]) if results.pose_landmarks else np.zeros((33, 3))
    lh = np.array([[res.x, res.y, res.z] for res in results.left_hand_landmarks.landmark]) if results.left_hand_landmarks else np.zeros((21, 3))
    rh = np.array([[res.x, res.y, res.z] for res in results.right_hand_landmarks.landmark]) if results.right_hand_landmarks else np.zeros((21, 3))

    # Kết quả: (75, 3) = pose (33) + left hand (21) + right hand (21)
    return np.concatenate([pose, lh, rh], axis=0)


def interpolate_missing_keypoints(seq_75):
    """Nội suy các frame bị thiếu keypoint trong chuỗi.

    Chiến lược ở đây là forward-fill bên trong khoảng có giá trị,
    và fill bằng frame gần nhất nếu nằm ngoài khung hợp lệ.

    Input: seq_75 shape (T, 75, 3)
    Output: mảng cùng shape với missing đã được điền.
    """
    T, V, C = seq_75.shape
    res = seq_75.copy()

    for v in range(V):
        # Tìm các frame có giá trị hợp lệ cho khớp v
        valid_frames = [t for t in range(T) if not np.all(res[t, v] == 0)]

        if len(valid_frames) == 0:
            # Khớp này hoàn toàn bị mất trong toàn video -> bỏ qua
            continue

        # Duyệt từng frame và fill nếu missing
        for t in range(T):
            if np.all(res[t, v] == 0):
                if t < valid_frames[0]:
                    # Trước frame hợp lệ đầu tiên: gán bằng frame đầu hợp lệ
                    res[t, v] = res[valid_frames[0], v]
                elif t > valid_frames[-1]:
                    # Sau frame hợp lệ cuối cùng: gán bằng frame cuối hợp lệ
                    res[t, v] = res[valid_frames[-1], v]
                else:
                    # Ở giữa: gán bằng frame hợp lệ trước nó (forward-fill)
                    prev_valid = max(idx for idx in valid_frames if idx < t)
                    res[t, v] = res[prev_valid, v]
    return res


def compute_hand_movement(seq_75):
    """Tính mức biến động trung bình của hai bàn tay trong chuỗi.

    Dùng để đánh giá xem video có nhiều chuyển động tay hay không.
    Input: seq_75 (T,75,3)
    Output: scalar (average movement)
    """
    # Lấy X,Y của 2 bàn tay (index 33..74)
    hand_seq = seq_75[:, 33:75, :2]
    # Hiệu theo thời gian
    diff = np.diff(hand_seq, axis=0)
    # Norm theo từng điểm, rồi trung bình
    movement = np.linalg.norm(diff, axis=-1)
    avg_movement = np.mean(movement)
    return avg_movement


def normalize_sequence_for_tgcn(seq_75):
    """Chuẩn hoá chuỗi keypoint và dẹt về định dạng (55, T*2) cho TGCN.

    Các bước:
    1) Nội suy missing
    2) Chuẩn hoá theo mũi (nose) làm origin và khoảng cách hai vai làm tỉ lệ
    3) Chọn 55 khớp theo `TGCN_INDICES` và chỉ giữ X,Y
    4) Dẹt sang shape (55, T*2)

    Trả về numpy array shape (55, T*2).
    """
    T = seq_75.shape[0]

    # 1) Điền missing
    seq_75 = interpolate_missing_keypoints(seq_75)

    # 2) Chuẩn hoá theo nose và khoảng cách vai
    res_seq = np.zeros_like(seq_75)
    for i in range(T):
        nose = seq_75[i, 0]
        s1, s2 = seq_75[i, 11], seq_75[i, 12]
        shoulder_dist = np.linalg.norm(s1 - s2)
        if shoulder_dist == 0:
            shoulder_dist = 1.0

        # Nếu frame có mũi hợp lệ thì chuẩn hoá từng điểm
        if not np.all(nose == 0):
            for j in range(75):
                if not np.all(seq_75[i, j] == 0):
                    res_seq[i, j] = (seq_75[i, j] - nose) / shoulder_dist

    # 3) Chọn 55 khớp và chỉ lấy X,Y
    seq_55 = res_seq[:, TGCN_INDICES, :2]

    # 4) Dẹt: (T, 55, 2) -> (55, T*2)
    seq_flat = seq_55.transpose(1, 0, 2).reshape(55, -1)

    return seq_flat


class SlidingWindowBuffer:
    """Buffer trượt để gom `window_size` frame cho inference thời gian thực."""

    def __init__(self, window_size=30):
        self.window_size = window_size
        self.buffer = []

    def add(self, keypoints):
        # Thêm keypoints (thường là (75,3) hoặc đã chuẩn hoá) vào buffer
        self.buffer.append(keypoints)
        if len(self.buffer) > self.window_size:
            # Nếu quá kích thước cửa sổ, loại frame cũ nhất
            self.buffer.pop(0)

    def is_full(self):
        return len(self.buffer) == self.window_size

    def get_window(self):
        # Trả numpy array shape (cur_len, ...)
        return np.array(self.buffer)
